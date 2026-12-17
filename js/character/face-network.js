// Small inference kernel for the three fixed graphs in assets/character.
// The weights and graph originate from Google MediaPipe, Apache 2.0.
// No framework, remote service, image upload or persistent face descriptors.
export function runFaceGraph(buffer, input) {
  const size = new DataView(buffer).getUint32(0, true);
  const graph = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const half = new Uint16Array(buffer, size + 4);
  const lookup = new Float32Array(65536);
  for (let i = 0; i < 32768; i++) {
    const exponent = i >> 10;
    const value = exponent ? (1 + (i & 1023) / 1024) * 2 ** (exponent - 15) : i / 16777216;
    lookup[i] = value;
    lookup[i + 32768] = -value;
  }
  const weights = new Float32Array(half.length);
  for (let i = 0; i < weights.length; i++) weights[i] = lookup[half[i]];

  // All tensors are square NHWC with batch 1. Convolution filters are OHWI.
  function conv(x, n, ci, m, co, k, stride, pad, w, bias, dilation=1) {
    const out = new Float32Array(m * m * co);
    if (k === 1) {
      for (let p = 0; p < n * n; p++) {
        const base = p * ci;
        let pos = w;
        for (let j = 0; j < co; j++) {
          let sum = weights[bias + j];
          for (let c = 0; c < ci; c++) sum += x[base + c] * weights[pos++];
          out[p * co + j] = sum;
        }
      }
      return out;
    }
    const patch = new Float32Array(k * k * ci);
    let at = 0;
    for (let row = 0; row < m; row++) for (let col = 0; col < m; col++) {
      const top = row * stride - pad, left = col * stride - pad;
      let pos = 0;
      for (let y = top; y < top + k*dilation; y+=dilation) for (let u = left; u < left + k*dilation; u+=dilation) {
        const start = (y * n + u) * ci;
        const valid = y >= 0 && u >= 0 && y < n && u < n;
        for (let c = 0; c < ci; c++) patch[pos++] = valid ? x[start + c] : 0;
      }
      pos = w;
      for (let j = 0; j < co; j++) {
        let sum = weights[bias + j];
        for (let c = 0; c < patch.length; c++) sum += patch[c] * weights[pos++];
        out[at++] = sum;
      }
    }
    return out;
  }

  function depthwise(x, n, ci, m, co, k, stride, pad, w, bias) {
    const out = new Float32Array(m * m * co);
    for (let row = 0; row < m; row++) for (let col = 0; col < m; col++) {
      const top = row * stride - pad, left = col * stride - pad, dest = (row * m + col) * co;
      for (let c = 0; c < co; c++) out[dest + c] = weights[bias + c];
      for (let y = Math.max(0, top); y < Math.min(n,top + k); y++) {
        for (let u = Math.max(0,left); u < Math.min(n,left + k); u++) {
          const src = (y * n + u) * ci, filter = w + ((y - top) * k + u - left) * ci;
          for (let c = 0; c < ci; c++) out[dest + c] += x[src + c] * weights[filter + c];
        }
      }
    }
    return out;
  }

  function pool(x, n, channels) {
    const out = new Float32Array(x.length / 4);
    let i = 0;
    for (let y = 0; y < n; y += 2) for (let u = 0; u < n; u += 2) {
      const base = (y * n + u) * channels;
      for (let c = 0; c < channels; c++) {
        const a = base + c, b = a + n * channels;
        out[i++] = Math.max(x[a], x[a + channels], x[b], x[b + channels]);
      }
    }
    return out;
  }

  // The hair decoder needs the precise maximum positions for the matching
  // upsampling pass. A flat index avoids reinterpreting coordinates later.
  function poolWithLocations(x,n,ci) {
    const out=new Float32Array(x.length/4);
    const indices=new Uint32Array(out.length);
    let dest=0;
    for(let row=0;row<n;row+=2) for(let col=0;col<n;col+=2) {
      const top=(row*n+col)*ci;
      for(let channel=0;channel<ci;channel++) {
        const a=top+channel, b=a+n*ci;
        let p=x[a]>=x[a+ci]?a:a+ci;
        if(x[b]>x[p]) p=b;
        if(x[b+ci]>x[p]) p=b+ci;
        indices[dest]=p;
        out[dest++]=x[p];
      }
    }
    return [out,indices];
  }

  function transpose(x,n,ci,co,k,w,bias) {
    const m=n*2;
    const out=new Float32Array(m*m*co);
    for(let i=0;i<out.length;i++) out[i]=weights[bias+i%co];
    for(let r=0;r<n;r++) for(let c=0;c<n;c++) {
      const src=(r*n+c)*ci;
      for(let ry=0;ry<k && r*2+ry<m;ry++) for(let cx=0;cx<k && c*2+cx<m;cx++) {
        const dest=((r*2+ry)*m+c*2+cx)*co;
        for(let j=0;j<co;j++) {
          const filter=w+((j*k+ry)*k+cx)*ci;
          let sum=0;
          for(let i=0;i<ci;i++) sum+=x[src+i]*weights[filter+i];
          out[dest+j]+=sum;
        }
      }
    }
    return out;
  }

  const values = new Map([[graph.input,input]]);
  const uses = new Map();
  function count(id) { uses.set(id, (uses.get(id) || 0) + 1); }
  function take(id) {
    const x = values.get(id);
    uses.set(id, uses.get(id) - 1);
    if (!uses.get(id)) values.delete(id);
    return x;
  }
  for (const [type,,src,other] of graph.code) {
    count(src);
    if (type === 'ADD' || type === 'CONCATENATION' || type==='MaxUnpooling2D') count(other);
  }
  for (const [type,dest,src,...args] of graph.code) {
    const x = take(src), [a,b] = args;
    let out;
    switch (type) {
      case 'CONV_2D': out = conv(x, ...args); break;
      case 'DEPTHWISE_CONV_2D': out = depthwise(x, ...args); break;
      case 'MAX_POOL_2D': out = pool(x,a,b); break;
      case 'Convolution2DTransposeBias': out=transpose(x,...args); break;
      case 'MaxPoolingWithArgmax2D': {
        const [pooled,indices]=poolWithLocations(x,b,args[2]);
        out=pooled;
        values.set(a,indices);
        break;
      }
      case 'MaxUnpooling2D': {
        const index=take(a);
        out=new Float32Array(4*x.length);
        for(let i=0;i<x.length;i++) out[index[i]]=x[i];
        break;
      }
      case 'PAD':
        out = new Float32Array(x.length / a * b);
        for (let i = 0, j = 0; i < x.length; i += a, j += b) {
          for (let c = 0; c < a; c++) out[j+c] = x[i+c];
        }
        break;
      case 'ADD': {
        const residual = take(a);
        out = new Float32Array(x.length);
        for (let i = 0; i < x.length; i++) out[i] = x[i] + residual[i];
        break;
      }
      case 'PRELU':
      case 'RELU':
        out = uses.get(src) ? x.slice() : x;
        if (type === 'PRELU') {
          for (let i = 0; i < x.length; i++) if (x[i] < 0) out[i] = x[i] * weights[b + i % a];
        } else {
          for (let i = 0; i < x.length; i++) if (x[i] < 0) out[i] = 0;
        }
        break;
      case 'CONCATENATION': {
        const tail = take(a);
        out = new Float32Array(x.length + tail.length);
        if(b) {
          for(let p=0;p<x.length;p+=b) for(let i=0;i<b;i++) {
            out[2*p+i]=x[p+i];
            out[2*p+b+i]=tail[p+i];
          }
        } else {
          out.set(x);
          out.set(tail, x.length);
        }
        break;
      }
      case 'LOGISTIC': out = new Float32Array([1 / (1 + Math.exp(-x[0]))]); break;
      case 'RESHAPE': out = x; break;
      default: throw new Error('Unsupported face model');
    }
    values.set(dest,out);
  }
  return graph.outputs.map(i => values.get(i));
}
