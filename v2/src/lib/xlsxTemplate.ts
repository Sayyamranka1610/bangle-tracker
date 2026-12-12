// @ts-nocheck
// Copied from bangle_v19.html (_buildDropdownXLSX): the order templates with dropdown lists.
// Only change: the Dye Gold section has no "Variety" column (this app has no varieties).

function _xlEsc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

function _buildDropdownXLSX(partyNames, dnames, dcodes, units, isVendor){
  // ── 1. Build shared strings (avoids inline strings Excel may reject) ──────
  const ss=[], idx={};
  const si=s=>{s=String(s||'');if(idx[s]!==undefined)return idx[s];idx[s]=ss.length;ss.push(s);return ss.length-1;};
  // Helper: string cell XML
  const sc=(col,row,str)=>`<c r="${_xlCol(col)}${row}" t="s"><v>${si(str)}</v></c>`;
  // Helper: formula cell XML (no t="s"; cached value 0 so Excel recalculates on open)
  const fc=(col,row,formula)=>`<c r="${_xlCol(col)}${row}"><f>${formula}</f><v>0</v></c>`;

  // ── 2. Sheet 1 rows (label column A, value column B — parser-compatible) ──
  const s1=[];
  if(isVendor){
    s1.push(`<row r="1">${sc(0,1,'Vendor Name')}</row>`);
    s1.push(`<row r="2">${sc(0,2,'Order Date')}</row>`);
    s1.push(`<row r="3">${sc(0,3,'Expected Delivery')}</row>`);
  } else {
    s1.push(`<row r="1">${sc(0,1,'Order ID')}</row>`);
    s1.push(`<row r="2">${sc(0,2,'Client Name')}</row>`);
    s1.push(`<row r="3">${sc(0,3,'Start Date')}</row>`);
  }
  s1.push(`<row r="4">${sc(0,4,'Bangle Type (cnc / dye_gold / both)')}</row>`);
  s1.push(`<row r="5">${sc(0,5,'Notes (Optional)')}</row>`);
  if(isVendor)s1.push(`<row r="6">${sc(0,6,'Order Type (pipe / karigar / plating)')}</row>`);
  s1.push(`<row r="7">${sc(0,7,'CNC DESIGNS & QUANTITIES')}</row>`);
  const cncHdr=['Design Name','Design Code','2/2','2/4','2/6','2/8','2/10','Total','Unit','Rate (₹)','Note'];
  s1.push(`<row r="8">${cncHdr.map((h,i)=>sc(i,8,h)).join('')}</row>`);
  // CNC data rows 9-21: Total column H = SUM of sizes C:G (2/2 thru 2/10)
  for(let r=9;r<=21;r++) s1.push(`<row r="${r}">${fc(7,r,`SUM(C${r}:G${r})`)}</row>`);
  s1.push(`<row r="22">${sc(0,22,'DYE GOLD DESIGNS')}</row>`);
  const dyeHdr=['Design Name','Design Code','2/2','2/4','2/6','2/8','2/10','2/12','Row Total','Unit','Rate (₹)','Note'];
  s1.push(`<row r="23">${dyeHdr.map((h,i)=>sc(i,23,h)).join('')}</row>`);
  // Dye Gold data rows 24-53: Row Total column J = SUM of sizes D:I (2/2 thru 2/12)
  for(let r=24;r<=53;r++) s1.push(`<row r="${r}">${fc(8,r,`SUM(C${r}:H${r})`)}</row>`);

  // ── Search Helper (rows 55-69) ───────────────────────────────────────────
  // Placed BELOW the data so the import parser (reads rows 9-53) is unaffected.
  // Uses IFERROR+INDEX+SMALL+IF+SEARCH array formulas — works in Excel 2016 & 2019, no macros.
  // User types in B57 (filter design names) or E57 (filter design codes).
  // <> must be XML-escaped as &lt;&gt; inside the <f> element.
  s1.push(`<row r="55">${sc(0,55,'-- SEARCH HELPER: type below to find designs instantly. Works in Excel 2016 and 2019 without macros. --')}</row>`);
  s1.push(`<row r="56">${sc(0,56,'HOW TO USE: Type any part of a name or code in the search cells below. Up to 10 matches appear automatically. Leave blank to see all.')}</row>`);
  s1.push(`<row r="57">${sc(0,57,'Search Design Name (type in cell B57) >')}${sc(3,57,'Search Design Code (type in cell E57) >')}</row>`);
  // B57 and E57 are the search input cells — left empty intentionally for user input
  s1.push(`<row r="58">${sc(0,58,'Matching Design Names:')}${sc(3,58,'Matching Design Codes:')}</row>`);
  // Array formula — name matches: reads B57 as search term, scans Lists column B
  const _srchNF=`IFERROR(INDEX(Lists!$B:$B,SMALL(IF((ISNUMBER(SEARCH($B$57,Lists!$B$2:$B$200)))*(Lists!$B$2:$B$200&lt;&gt;""),ROW(Lists!$B$2:$B$200)),ROW()-ROW($B$59)+1)),"")`;
  // Array formula — code matches: reads E57 as search term, scans Lists column C
  const _srchCF=`IFERROR(INDEX(Lists!$C:$C,SMALL(IF((ISNUMBER(SEARCH($E$57,Lists!$C$2:$C$200)))*(Lists!$C$2:$C$200&lt;&gt;""),ROW(Lists!$C$2:$C$200)),ROW()-ROW($E$59)+1)),"")`;
  // First row of each array formula range — carries the full formula + ref spanning 10 rows
  s1.push(`<row r="59"><c r="B59"><f t="array" ref="B59:B68">${_srchNF}</f><v></v></c><c r="E59"><f t="array" ref="E59:E68">${_srchCF}</f><v></v></c></row>`);
  // Rows 60-68 — part of the same array formula range; empty formula tag marks them as array members
  for(let r=60;r<=68;r++) s1.push(`<row r="${r}"><c r="B${r}"><f t="array"/></c><c r="E${r}"><f t="array"/></c></row>`);
  s1.push(`<row r="69">${sc(0,69,'Tip: leave search cell empty to see all designs. You can also type any name directly in column A above even if it is not in this list.')}</row>`);

  // ── 3. Lists sheet (sheet2, hidden) — dropdown source data ───────────────
  const s2=[];
  const lstHdr=isVendor
    ?['VENDOR NAMES','DESIGN NAMES','DESIGN CODES','UNITS']
    :['CUSTOMER NAMES','DESIGN NAMES','DESIGN CODES','UNITS'];
  s2.push(`<row r="1">${lstHdr.map((h,i)=>sc(i,1,h)).join('')}</row>`);
  const pLen=partyNames.length, dLen=dnames.length, cLen=dcodes.length, uLen=units.length;
  const lMax=Math.max(pLen,dLen,cLen,uLen,1);
  for(let i=0;i<lMax;i++){
    const r=i+2; // data starts at row 2 in Lists sheet
    const cells=[];
    if(partyNames[i])cells.push(sc(0,r,partyNames[i]));
    if(dnames[i])    cells.push(sc(1,r,dnames[i]));
    if(dcodes[i])    cells.push(sc(2,r,dcodes[i]));
    if(units[i])     cells.push(sc(3,r,units[i]));
    if(cells.length) s2.push(`<row r="${r}">${cells.join('')}</row>`);
  }

  // ── 4. Data validation XML (the actual dropdown arrows) ───────────────────
  // sqref = the cell(s) that get the dropdown arrow
  // formula1 = range in the Lists sheet that provides the options
  // Ensure formula ranges are always valid (at least 1 row of data)
  const pEnd=Math.max(pLen,1)+1, dEnd=Math.max(dLen,1)+1, cEnd=Math.max(cLen,1)+1, uEnd=Math.max(uLen,1)+1;
  const partyCell=isVendor?'B1':'B2';
  const dvs=[
    // Party name
    {sqref:partyCell, f:`Lists!$A$2:$A$${pEnd}`},
    // Bangle Type — fixed 3-option list
    {sqref:'B4', f:'"cnc,dye_gold,both"'},
    // Order Type (vendor template only) — pipe / karigar / plating
    ...(isVendor?[{sqref:'B6', f:'"pipe,karigar,plating"'}]:[]),
    // Design name — CNC rows 9-21 and Dye Gold rows 24-53
    {sqref:'A9:A21',  f:`Lists!$B$2:$B$${dEnd}`},
    {sqref:'A24:A53', f:`Lists!$B$2:$B$${dEnd}`},
    // Design code — CNC and Dye Gold
    {sqref:'B9:B21',  f:`Lists!$C$2:$C$${cEnd}`},
    {sqref:'B24:B53', f:`Lists!$C$2:$C$${cEnd}`},
    // Unit — CNC col I (idx 8), Dye Gold col K (idx 10)
    {sqref:'I9:I21',  f:`Lists!$D$2:$D$${uEnd}`},
    {sqref:'J24:J53', f:`Lists!$D$2:$D$${uEnd}`},
  ];
  // showErrorMessage="0" = no popup at all — type anything freely, accepted silently.
  // The dropdown arrow still appears for browsing. New names go through the app's
  // upload approval flow as normal. No Excel dialog blocks the user.
  const dvXml=`<dataValidations count="${dvs.length}">${dvs.map(v=>
    `<dataValidation type="list" allowBlank="1" showDropDown="0" showInputMessage="0" showErrorMessage="0" sqref="${v.sqref}">`+
    `<formula1>${v.f}</formula1></dataValidation>`).join('')}</dataValidations>`;

  // ── 5. Shared strings XML ─────────────────────────────────────────────────
  const ssXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${ss.length}" uniqueCount="${ss.length}">`+
    ss.map(s=>`<si><t xml:space="preserve">${_xlEsc(s)}</t></si>`).join('')+`</sst>`;

  // ── 6. Worksheet XMLs ─────────────────────────────────────────────────────
  const colsMain=`<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/>`+
    `<col min="3" max="12" width="8" customWidth="1"/></cols>`;
  const sheet1Xml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`+
    colsMain+`<sheetData>${s1.join('')}</sheetData>${dvXml}</worksheet>`;

  const colsLst=`<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/>`+
    `<col min="3" max="3" width="22" customWidth="1"/><col min="4" max="4" width="12" customWidth="1"/></cols>`;
  const sheet2Xml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`+
    colsLst+`<sheetData>${s2.join('')}</sheetData></worksheet>`;

  // ── 7. Standard XLSX package files ───────────────────────────────────────
  const ct=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`+
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`+
    `<Default Extension="xml" ContentType="application/xml"/>`+
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`+
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`+
    `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`+
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>`+
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;

  const rootRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const wbXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`+
    `<sheets><sheet name="Order Template" sheetId="1" r:id="rId1"/>`+
    `<sheet name="Lists" sheetId="2" r:id="rId2" state="hidden"/></sheets></workbook>`;

  const wbRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>`+
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>`+
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`+
    `<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const stylesXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`+
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`+
    `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>`+
    `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>`+
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`+
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`+
    `<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;

  // ── 8. Build the ZIP (XLSX = ZIP of XML files) ────────────────────────────
  return _makeXlsxZip([
    {n:'[Content_Types].xml',          d:ct},
    {n:'_rels/.rels',                  d:rootRels},
    {n:'xl/workbook.xml',              d:wbXml},
    {n:'xl/_rels/workbook.xml.rels',   d:wbRels},
    {n:'xl/worksheets/sheet1.xml',     d:sheet1Xml},
    {n:'xl/worksheets/sheet2.xml',     d:sheet2Xml},
    {n:'xl/sharedStrings.xml',         d:ssXml},
    {n:'xl/styles.xml',                d:stylesXml},
  ]);
}

function _xlCol(n){let s='';n++;while(n>0){s=String.fromCharCode(64+((n-1)%26+1))+s;n=Math.floor((n-1)/26);}return s;}

function _makeXlsxZip(files){
  const enc=new TextEncoder();
  // CRC-32 lookup table
  const T=new Uint32Array(256);
  for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);T[i]=c;}
  const crc32=d=>{let c=0xFFFFFFFF;for(let i=0;i<d.length;i++)c=(c>>>8)^T[(c^d[i])&0xFF];return(c^0xFFFFFFFF)>>>0;};

  const entries=files.map(f=>({nm:enc.encode(f.n),dat:enc.encode(f.d)}));
  const localParts=[]; const cdParts=[]; let off=0;
  entries.forEach(e=>{
    const crc=crc32(e.dat);
    const lh=new Uint8Array(30+e.nm.length);
    const lv=new DataView(lh.buffer);
    lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0,true);
    lv.setUint16(8,0,true);lv.setUint16(10,0,true);lv.setUint16(12,0x4B26,true);
    lv.setUint32(14,crc,true);lv.setUint32(18,e.dat.length,true);lv.setUint32(22,e.dat.length,true);
    lv.setUint16(26,e.nm.length,true);lv.setUint16(28,0,true);lh.set(e.nm,30);
    localParts.push(lh,e.dat);
    const cd=new Uint8Array(46+e.nm.length);
    const cv=new DataView(cd.buffer);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);
    cv.setUint16(8,0,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,0x4B26,true);
    cv.setUint32(16,crc,true);cv.setUint32(20,e.dat.length,true);cv.setUint32(24,e.dat.length,true);
    cv.setUint16(28,e.nm.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);
    cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,off,true);
    cd.set(e.nm,46);cdParts.push(cd);
    off+=30+e.nm.length+e.dat.length;
  });
  const cdSize=cdParts.reduce((s,c)=>s+c.length,0);
  const eocd=new Uint8Array(22);const ev=new DataView(eocd.buffer);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);
  ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);
  ev.setUint32(12,cdSize,true);ev.setUint32(16,off,true);ev.setUint16(20,0,true);
  const all=[...localParts,...cdParts,eocd];
  const total=all.reduce((s,p)=>s+p.length,0);
  const out=new Uint8Array(total);let p=0;
  for(const a of all){out.set(a,p);p+=a.length;}
  return out;
}

export function downloadDropdownTemplate(partyNames: string[], dnames: string[], dcodes: string[], units: string[], isVendor: boolean): void {
  const buf = _buildDropdownXLSX(partyNames, dnames, dcodes, units, isVendor);
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = isVendor ? 'Vendor_Order_Template.xlsx' : 'Customer_Order_Template.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildDropdownTemplate(partyNames: string[], dnames: string[], dcodes: string[], units: string[], isVendor: boolean): Uint8Array {
  return _buildDropdownXLSX(partyNames, dnames, dcodes, units, isVendor);
}
