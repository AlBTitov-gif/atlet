// Authoring only. Run with the directory containing the two transparent
// product sheets. The editor uses one offline atlas, without sharp.
const sharp=require('sharp');
const path=require('node:path');
const src=name=>sharp(path.join(process.argv[2],name+'.png'));
const output=path.resolve(__dirname,'../../assets/character/woman-accessories.webp');

// Temple arms behind the lens are visible in a product photograph. Once
// worn they are hidden by the head. Preserve hinges and near-side arms.
const hiddenArms=[
  'M43 148L103 213L102 237L77 236L45 171Z M462 148L400 213L400 237L428 236L461 171Z',
  'M536 134L628 134L631 151L536 151Z M688 137L723 133L798 190L796 225L759 214L684 148Z',
  'M48 471Q84 479 114 553L91 574Q67 510 47 493Z M451 471Q420 479 388 553L410 574Q436 510 455 493Z',
  'M546 456L615 457L625 474L543 474Z M682 464Q754 464 790 532L762 552L676 487Z'
];
// Opaque tinted glass follows each inner rim, excluding the bridge.
const lenses=[
  'M43 844C43 744 225 757 225 844C225 886 200 952 124 952C57 952 43 893 43 844Z',
  'M284 844C284 758 461 743 461 844C461 900 447 952 389 952C314 952 284 886 284 844Z',
  'M535 825C537 729 625 786 625 845C625 890 610 938 579 938C546 938 531 883 535 825Z',
  'M673 844C669 754 826 756 825 845C825 903 807 951 754 951C707 951 677 898 673 844Z'
];
const svg=markup=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024">'+markup+'</svg>');
async function build() {
  const clean=await src('womanGlasses').composite([
    {input:svg('<path d="'+hiddenArms.join(' ')+'"/>'),blend:'dest-out'},
    {input:svg('<defs><linearGradient id="t" x2="0" y2="1"><stop stop-color="#1b101e"/><stop offset="0.52" stop-color="#492533"/><stop offset="1" stop-color="#99685b"/></linearGradient></defs>'+
      '<path d="'+lenses.join(' ')+'" fill="url(#t)" opacity=".91"/>'+
      '<path d="M66 817Q84 769 157 783Q93 785 66 817M308 816Q338 772 409 780Q347 788 308 816M690 811Q712 772 773 781Q724 787 690 811" fill="#eadce7" opacity=".29"/>')}
  ]).png().toBuffer();
  const items=[{input:clean,left:0,top:0}];
  for(let i=0;i<6;i++) {
    const input=await src('womanJewels').extract({left:i%3*512,top:i<3?0:512,width:512,height:512})
      .resize(256).png().toBuffer();
    items.push({input,top:1024,left:256*i});
  }
  await sharp({create:{width:1536,height:1280,channels:4,background:'#00000000'}})
    .composite(items).webp({quality:96,alphaQuality:100,effort:5}).toFile(output);
}
build().catch(error=>{console.error(error);process.exitCode=1;});
