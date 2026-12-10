(() => {
  'use strict';
  // ZIP32 STORE: the PDFs are already compressed. Blob parts avoid a second full-size byte buffer.
  const encoder=new TextEncoder(), cap=160*1024*1024;
  const table=Uint32Array.from({length:256},(_,i)=>{
    for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);
    return i>>>0;
  });
  function crc(bytes){
    let n=-1;
    for(const b of bytes)n=(n>>>8)^table[(n^b)&255];
    return (n^-1)>>>0;
  }
  const safe=s=>String(s).normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu,' ').trim().replace(/[ .]+$/u,'').replace(/\s+/gu,' ').slice(0,145);
  const month=label=>safe(label).replace(/^ประจำเดือน\s*/u,'เดือน ');
  const pdfName=(person,label)=>safe('PA '+safe(person)+' '+month(label))+'.pdf';
  const zipName=label=>safe('PA ทุกคน '+month(label))+'.zip';
  function archive(){
    const parts=[], directory=[], names=new Set();
    let used=0, cd=0, finished=false;
    const fixed=(length,fields)=>{
      const bytes=new Uint8Array(length), v=new DataView(bytes.buffer);
      for(const [offset,value,width] of fields)width===2?v.setUint16(offset,value,true):v.setUint32(offset,value,true);
      return bytes;
    };
    function add(name,bytes){
      if(finished||!(bytes instanceof Uint8Array)||names.has(name)||name.includes('/')||name.includes('\\')||!/\.(pdf|txt)$/u.test(name))throw Error('Invalid PA ZIP entry');
      const title=encoder.encode(name), size=bytes.length;
      if(!title.length||title.length>1024||size<1||used+cd+size+title.length*2+120>cap||names.size>=130)
        throw Object.assign(Error('Archive too large'),{code:'PA_BULK_LIMIT'});
      const checksum=crc(bytes), fields=[[4,20,2],[6,0x800,2],[12,33,2],[14,checksum,4],[18,size,4],[22,size,4],[26,title.length,2]];
      parts.push(fixed(30,[[0,0x04034b50,4],...fields]),title,bytes);
      directory.push(fixed(46,[[0,0x02014b50,4],[4,20,2],...fields.map(([o,v,w])=>[o+2,v,w]),[42,used,4]]),title);
      used+=30+title.length+size;cd+=46+title.length;names.add(name);
    }
    function finish(){
      if(finished||!names.size)throw Error('No PA ZIP entries');
      finished=true;
      const end=fixed(22,[[0,0x06054b50,4],[8,names.size,2],[10,names.size,2],[12,cd,4],[16,used,4]]);
      return new Blob([...parts,...directory,end],{type:'application/zip'});
    }
    return {add,finish};
  }
  function download(blob,name){
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  const api=Object.freeze({archive,pdfName,zipName,download});
  if(typeof module!=='undefined')module.exports=api;
  else window.PaBulk=api;
})();
