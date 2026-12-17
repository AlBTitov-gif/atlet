"""Convert Google's Apache-2.0 models into local FP16 arrays for the browser.
Offline asset build only. Inputs: face_landmarker.task and hair_segmenter.tflite.
"""
import json
import struct
import sys
import zipfile
from hashlib import sha256
from pathlib import Path

import numpy as np
import tflite

DEST = Path(__file__).resolve().parents[2] / "assets/character"
OPS = {v: k for k, v in vars(tflite.BuiltinOperator).items() if type(v) == int}
TASK_HASH = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"
HAIR_HASH = "2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84"


def pack(file, out):
    net = tflite.Model.GetRootAsModel(file, 0)
    graph = net.Subgraphs(0)
    tensors = [graph.Tensors(i) for i in range(graph.TensorsLength())]
    shapes = [t.ShapeAsNumpy().tolist() for t in tensors]
    params, code, offsets = bytearray(), [], {}

    def constant(i):
        return net.Buffers(tensors[i].Buffer()).DataAsNumpy().tobytes()

    def offset(i):
        if i not in offsets:
            assert tensors[i].Type() == tflite.TensorType.FLOAT32
            data = np.frombuffer(constant(i), dtype="<f4").astype("<f2")
            assert data.size == np.prod(shapes[i]) and np.all(np.isfinite(data))
            offsets[i] = len(params) // 2
            params.extend(data.tobytes())
        return offsets[i]

    def options(cls):
        obj = cls()
        opts = op.BuiltinOptions()
        obj.Init(opts.Bytes, opts.Pos)
        return obj

    for idx in range(graph.OperatorsLength()):
        op = graph.Operators(idx)
        kind = OPS[net.OperatorCodes(op.OpcodeIndex()).BuiltinCode()]
        x, *args = op.InputsAsNumpy().tolist()
        y = op.OutputsAsNumpy().tolist()[0]
        if kind == "DEQUANTIZE":
            if y not in offsets:
                assert tensors[x].Type() == tflite.TensorType.FLOAT16
                offsets[y] = len(params) // 2
                params.extend(constant(x))
            continue
        if kind == "CUSTOM":
            kind = net.OperatorCodes(op.OpcodeIndex()).CustomCode().decode()
            cfg = op.CustomOptionsAsNumpy().view("<i4").tolist()
            if kind == "Convolution2DTransposeBias":
                assert cfg == [1, 2, 2]
                _, n, w, channels = shapes[x]
                _, m, width, outputs = shapes[y]
                co, k, kw, ci = shapes[args[0]]
                assert n == w and m == width == 2*n and k == kw and co == outputs and ci == channels
                args = [n, channels, outputs, k, *[offset(i) for i in args]]
            elif kind == "MaxPoolingWithArgmax2D":
                assert cfg[:5] == [1, 2, 2, 2, 2] and op.OutputsLength() == 2
                args = [int(op.Outputs(1)), *shapes[x][2:]]
            elif kind == "MaxUnpooling2D":
                assert cfg[:5] == [2, 2, 2, 2, 2]
            else:
                raise ValueError(kind)
        elif kind in ("CONV_2D", "DEPTHWISE_CONV_2D"):
            depthwise = kind.startswith("DEPTH")
            opts = options(tflite.DepthwiseConv2DOptions if depthwise else tflite.Conv2DOptions)
            dilation = opts.DilationHFactor()
            assert dilation == opts.DilationWFactor() and (not depthwise or dilation == 1)
            assert opts.StrideH() == opts.StrideW() and not opts.FusedActivationFunction()
            _, n, w, channels = shapes[x]
            _, m, width, outputs = shapes[y]
            _, k, kw, _ = shapes[args[0]]
            assert n == w and m == width and k == kw
            pad = max(0, ((m - 1) * opts.StrideH() + (k-1)*dilation + 1 - n) // 2)
            args = [n, channels, m, outputs, k, opts.StrideH(), pad, *[offset(i) for i in args]]
            if dilation > 1:
                args.append(dilation)
        elif kind == "PAD":
            pads = np.frombuffer(constant(args[0]), dtype="<i4")
            assert not np.any(pads[:-1])
            args = [shapes[x][-1], shapes[y][-1]]
        elif kind == "PRELU":
            args = [shapes[y][-1], offset(args[0])]
        elif kind == "MAX_POOL_2D":
            opts = options(tflite.Pool2DOptions)
            assert opts.StrideH() == opts.StrideW() == opts.FilterWidth() == opts.FilterHeight() == 2
            args = shapes[x][2:]
        elif kind == "CONCATENATION":
            axis = options(tflite.ConcatenationOptions).Axis()
            assert len(args) == 1 and axis in (1, -1)
            if axis == -1:
                assert shapes[x] == shapes[args[0]]
                args.append(shapes[x][-1])
        elif kind == "RESHAPE":
            args = []
        elif kind not in ("RELU", "ADD", "LOGISTIC"):
            raise ValueError(kind)
        code.append([kind, y, x, *args])

    payload = json.dumps(dict(input=int(graph.Inputs(0)), outputs=graph.OutputsAsNumpy().tolist(),
                              code=code), separators=(",", ":")).encode()
    payload += b" " * (-len(payload) % 4)
    (DEST / out).write_bytes(struct.pack("<I", len(payload)) + payload + params)
    print(out, len(code), "operators,", len(params), "bytes of FP16 weights")


if __name__ == "__main__":
    task = Path(sys.argv[1])
    assert sha256(task.read_bytes()).hexdigest() == TASK_HASH
    DEST.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(task) as archive:
        pack(archive.read("face_detector.tflite"), "detector.bin")
        pack(archive.read("face_landmarks_detector.tflite"), "landmarks.bin")
    if len(sys.argv) > 2:
        hair = Path(sys.argv[2]).read_bytes()
        assert sha256(hair).hexdigest() == HAIR_HASH
        pack(hair, "hair-mask.bin")
