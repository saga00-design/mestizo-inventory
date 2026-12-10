// Exports use only the authenticated inventory records already read from Firestore.
const encoder = new TextEncoder();
export const columns = ['Department','Section','Item ID','Item','Category','Unit','Location','Barcode','Stock count','Next count','Difference','Notes','Stock count date','Count month','Section status','Photo','Supplier','Cost price (GBP)','Stock value (GBP)','Next stock value (GBP)','Source total cost (GBP)'];
export const unifiedFields=[['Target','target'],['Actual (latest observation)','actual'],['Difference to target','targetDifference'],['To buy','toBuy'],['Observation date','observationDate'],['Observation source','observationSource'],['Purchased','purchased'],['Returned','returned'],['Transfer in','inbound'],['Transfer out','outbound'],['Expected stock','expectedStock'],['Consumption','consumption'],['Waste','wasted'],['Breakage','broken'],['Unclassified','unclassified'],['Counted by','countedBy'],['Count status','countStatus']];
export function exportRows(records, photoFiles = false, options={}) {
  const files = [];
  const rows = records.map((record,index) => {
    let photo = record.photo || '';
    if (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)) throw new Error('photoError');
    if (photoFiles && photo) {
      const filename = 'photos/' + String(index+1).padStart(4,'0') + '.jpg';
      const bytes = Uint8Array.from(atob(photo.slice('data:image/jpeg;base64,'.length)), c=>c.charCodeAt(0));
      files.push({name:filename,bytes});
      photo=filename;
    }
    return [record.department,record.section,record.id,record.name,record.category,record.unit,record.location,record.barcode,record.previous,record.current,record.difference,record.notes,record.countDate,record.month,record.status,photo,record.supplier,record.costPrice,record.stockValue,record.nextValue,record.sourceTotalCost,...(options.unified?unifiedFields.map(([,key])=>record[key]):[])].map(value=>value??'');
  });
  return {rows:[options.unified?[...columns,...unifiedFields.map(([title])=>title)]:columns,...rows],files};
}
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=(n&1)?(0xedb88320^(n>>>1)):n>>>1;
  return n>>>0;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
// Standard uncompressed ZIP. JPEG files are already compressed.
export function makeZip(entries) {
  const local=[], central=[]; let offset=0, centralSize=0;
  const header=(size)=>{const bytes=new Uint8Array(size);return {bytes,v:new DataView(bytes.buffer)};};
  for(const {name,bytes:raw} of entries){
    const filename=encoder.encode(name),bytes=typeof raw==='string'?encoder.encode(raw):raw;
    const crc=crc32(bytes), length=bytes.length;
    if(length>0xffffffff||offset>0xffffffff||filename.length>65535||entries.length>65535)throw new Error('error');
    const l=header(30),c=header(46);
    l.v.setUint32(0,0x04034b50,true);l.v.setUint16(4,20,true);l.v.setUint16(6,0x800,true);l.v.setUint16(12,33,true);
    l.v.setUint32(14,crc,true);l.v.setUint32(18,length,true);l.v.setUint32(22,length,true);l.v.setUint16(26,filename.length,true);
    c.v.setUint32(0,0x02014b50,true);c.v.setUint16(4,20,true);c.v.setUint16(6,20,true);c.v.setUint16(8,0x800,true);c.v.setUint16(14,33,true);
    c.v.setUint32(16,crc,true);c.v.setUint32(20,length,true);c.v.setUint32(24,length,true);c.v.setUint16(28,filename.length,true);c.v.setUint32(42,offset,true);
    local.push(l.bytes,filename,bytes);central.push(c.bytes,filename);
    offset+=30+filename.length+length;centralSize+=46+filename.length;
  }
  if(offset+centralSize>0xffffffff)throw new Error('error');
  const end=header(22);end.v.setUint32(0,0x06054b50,true);end.v.setUint16(8,entries.length,true);end.v.setUint16(10,entries.length,true);end.v.setUint32(12,centralSize,true);end.v.setUint32(16,offset,true);
  return new Blob([...local,...central,end.bytes],{type:'application/zip'});
}
