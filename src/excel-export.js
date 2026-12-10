import { makeZip, unifiedFields } from './inventory-export.js';

// Standard Office Open XML: actual JPEG bytes embedded inside the workbook.
// No additional runtime dependency, external image URLs or network requests.
const S='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P='http://schemas.openxmlformats.org/package/2006/relationships';
const X='http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const A='http://schemas.openxmlformats.org/drawingml/2006/main';
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const rel=(id,type,target)=>`<Relationship Id="${id}" Type="${R}/${type}" Target="${esc(target)}"/>`;
const rels=body=>`${declaration}<Relationships xmlns="${P}">${body}</Relationships>`;
const col=i=>{let s='';for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
const globalEquipmentFields=[['Photo','photo',18],['Category','category',23],['Item','name',43],['Stock count','previous',15],['Next count','current',15],['Difference','difference',15],['Notes','notes',44],['Department','department',23],['Section','section',23],['Unit','unit',13],['Location','location',20],['Barcode','barcode',20],['Stock count date','countDate',18],['Count month','month',16],['Section status','status',21],['Item ID','id',32],['Supplier','supplier',23],['Cost price (GBP)','costPrice',18],['Stock value (GBP)','stockValue',18],['Next stock value (GBP)','nextValue',20],['Source total cost (GBP)','sourceTotalCost',22]];
function cell(value,ref,style){
  if(typeof value==='number'&&Number.isFinite(value))return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  if(value===undefined||value===null||value==='')return `<c r="${ref}" s="${style}"/>`;
  // inline strings also prevent formula execution on user-supplied values.
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}
export function jpegSize(bytes){
  // Read JPEG SOF markers; retain aspect ratio in the worksheet.
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let p=2;
  while(p+4<bytes.length){
    if(bytes[p++]!==255)return null;
    while(bytes[p]===255)p++;
    const marker=bytes[p++];
    if(marker===217||marker===218)return null;
    if(marker===1||(marker>=208&&marker<=215))continue;
    const len=(bytes[p]<<8)|bytes[p+1];
    if(len<2||p+len>bytes.length)return null;
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&len>=7){
      const h=(bytes[p+3]<<8)|bytes[p+4],w=(bytes[p+5]<<8)|bytes[p+6];
      return w&&h?{w,h}:null;
    }
    p+=len;
  }
  return null;
}
function picture(row,id,w,h){
  const scale=Math.min(100/w,100/h), cx=Math.max(1,Math.round(w*scale*9525)),cy=Math.max(1,Math.round(h*scale*9525));
  const dx=Math.round((118*9525-cx)/2),dy=Math.round((112*9525-cy)/2);
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${dx}</xdr:colOff><xdr:row>${row-1}</xdr:row><xdr:rowOff>${dy}</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Product photo ${id}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
}
const styles=`${declaration}<styleSheet xmlns="${S}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF721C32"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF721C32"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFE3DDDA"/></left><right style="thin"><color rgb="FFE3DDDA"/></right><top style="thin"><color rgb="FFE3DDDA"/></top><bottom style="thin"><color rgb="FFE3DDDA"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export function workbookEntries(records,options={}){
  const standardFields=globalEquipmentFields;
  const fields=options.equipmentCombined?[['Photo','photo',18],['Item','name',40],['Category','category',22],['Unit','unit',13],['Barcode','barcode',20],['Bar 1','bar1',14],['Bar 2','bar2',14],['Bodega Esquina','bodega',18],['Bar total','combined',15],['Legacy combined','legacyCombined',20]]:options.unified?[...standardFields,...unifiedFields.map(([title,key])=>[title,key,18])]:standardFields;
  const groups=new Map();
  for(const record of records){
    const name=String(record.section||record.department||'Unassigned');
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(record);
  }
  if(!groups.size)groups.set('Inventory',[]);
  const entries=[],add=(name,bytes)=>entries.push({name,bytes});
  const sheetNames=new Set(),sheets=[],workbookRels=[],overrides=[];
  const override=(path,type)=>overrides.push(`<Override PartName="/${path}" ContentType="${type}"/>`);
  let imageId=0,n=0;
  for(const [label,items] of groups){
    n++;
    const base=label.replace(/[\\/?:*\[\]]/g,' ').replace(/^'+|'+$/g,'').trim().slice(0,31)||'Inventory';
    let sheet=base,k=2;while(sheetNames.has(sheet.toLowerCase())){const suffix=' '+k++;sheet=base.slice(0,31-suffix.length)+suffix;}
    sheetNames.add(sheet.toLowerCase());sheets.push(`<sheet name="${esc(sheet)}" sheetId="${n}" r:id="rId${n}"/>`);
    workbookRels.push(rel('rId'+n,'worksheet','worksheets/sheet'+n+'.xml'));
    const drawing=[],imageRels=[],rows=[];
    rows.push(`<row r="1" ht="28" customHeight="1">${cell('Mestizo Inventory — '+label,'A1',3)}</row>`);
    rows.push(`<row r="2" ht="22" customHeight="1">${cell('Products: '+items.length,'A2',0)}</row>`);
    rows.push(`<row r="3" ht="26" customHeight="1">${fields.map(([title],i)=>cell(title,col(i)+'3',1)).join('')}</row>`);
    for(let i=0;i<items.length;i++){
      const item=items[i],row=i+4;let hasPhoto=false;
      if(item.photo){
        if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.photo))throw new Error('photoError');
        const bytes=Uint8Array.from(atob(item.photo.slice('data:image/jpeg;base64,'.length)),c=>c.charCodeAt(0));
        const size=jpegSize(bytes);
        if(!size)throw new Error('photoError');
        const id=++imageId;
        add('xl/media/image'+id+'.jpg',bytes);
        imageRels.push(rel('rId'+id,'image','../media/image'+id+'.jpg'));
        drawing.push(picture(row,id,size.w,size.h));hasPhoto=true;
      }
      rows.push(`<row r="${row}" ht="84" customHeight="1">${fields.map(([,key],j)=>cell(key==='photo'?(hasPhoto?'':'No photo'):item[key],col(j)+row,2)).join('')}</row>`);
    }
    const last=col(fields.length-1),end=items.length+3;
    const sheetPath='xl/worksheets/sheet'+n+'.xml';
    add(sheetPath,`${declaration}<worksheet xmlns="${S}" xmlns:r="${R}"><dimension ref="A1:${last}${end}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${fields.map(([,key,width],i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A3:${last}${end}"/><mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>${drawing.length?'<drawing r:id="rId1"/>':''}</worksheet>`);
    override(sheetPath,'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
    if(drawing.length){
      const drawPath='xl/drawings/drawing'+n+'.xml';
      add(drawPath,`${declaration}<xdr:wsDr xmlns:xdr="${X}" xmlns:a="${A}" xmlns:r="${R}">${drawing.join('')}</xdr:wsDr>`);
      add('xl/drawings/_rels/drawing'+n+'.xml.rels',rels(imageRels.join('')));
      add('xl/worksheets/_rels/sheet'+n+'.xml.rels',rels(rel('rId1','drawing','../drawings/drawing'+n+'.xml')));
      override(drawPath,'application/vnd.openxmlformats-officedocument.drawing+xml');
    }
  }
  add('xl/styles.xml',styles);workbookRels.push(rel('rId'+(n+1),'styles','styles.xml'));
  add('xl/workbook.xml',`${declaration}<workbook xmlns="${S}" xmlns:r="${R}"><bookViews><workbookView/></bookViews><sheets>${sheets.join('')}</sheets></workbook>`);
  add('xl/_rels/workbook.xml.rels',rels(workbookRels.join('')));
  add('_rels/.rels',rels(rel('rId1','officeDocument','xl/workbook.xml')));
  override('xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');
  override('xl/styles.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml');
  add('[Content_Types].xml',`${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>${overrides.join('')}</Types>`.replace('application/vnd.openxmlformats-package.relationships+xml','application/vnd.openxmlformats-package.relationships+xml'));
  return entries;
}
export function makeWorkbook(records,options={}){return makeZip(workbookEntries(records,options));}
