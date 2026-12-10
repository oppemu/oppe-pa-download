(() => {
  'use strict';
  const mount = document.getElementById('pa-layout-pages');
  const preview = mount?.closest('.pa-paper-view');
  if (preview && typeof ResizeObserver === 'function') {
    const resizePreview = () => {
      if (preview.clientWidth > 0) mount.style.setProperty('--pa-mobile-preview-scale', Math.min(1, preview.clientWidth / 1020));
    };
    resizePreview();
    new ResizeObserver(resizePreview).observe(preview);
  }
  const name = document.getElementById('pa-layout-name');
  const viewPeriod=document.getElementById('pa-layout-period');
  if (!mount || !name || !viewPeriod || !window.PaPagination || !window.PaEvidence) return;
  const reportPeriod=()=>window.PaEvidence.periodFor(viewPeriod.value)||window.PaEvidence.period(new Date(),0);
  function defaultPeriod(){viewPeriod.value=window.PaEvidence.period(new Date(),0).month;}
  defaultPeriod();
  const sections = [
    ['1.1 ยกระดับการคัดแยกขยะ'],
    ['1.2 Digital Transformation'],
    ['2. ภาระงานประจำ','2.1 ปฏิบัติงานให้บริการ','2.2.1 รับกิ่งไม้สดและบดหย่อย'],
    ['2.2.2 ขึ้นกองปุ๋ย'],
    ['2.2.3 ดูแลกองปุ๋ย'],
    ['2.2.4 ย่อยกองปุ๋ยและตากแดด'],
    ['2.2.5 เก็บปุ๋ยที่ตากแห้ง'],
    ['2.2.6 บรรจุปุ๋ยเพื่อจำหน่าย'],
    ['2.2.7 ดูแลความเรียบร้อยของพื้นที่'],
    ['2.3 ผลิตน้ำหมักชีวภาพ'],
    ['2.4 สนับสนุนภารกิจและการออกกำลังกาย'],
    ['2.5 กำจัดเศษอาหาร'],
    ['3.1 จัดการขยะอันตราย','4.1 ช่วยงานกิจกรรมส่วนกลาง']
  ];
  const titles = ['ภาระงานตามข้อตกลงการปฏิบัติงาน','รายงานความก้าวหน้าการปฏิบัติงานตามตัวชี้วัดเป้าหมายความสำเร็จของภาระงาน','ปัญหา/อุปสรรค'];
  const node = (tag, attrs = {}, label = '') => {
    const element = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => element.setAttribute(k, v));
    if (label) element.textContent = label;
    return element;
  };
  let identity;
  const signerPositions=new Map(), signerRequests=new Map();
  const thaiDate=new Intl.DateTimeFormat('th-TH-u-ca-buddhist',{timeZone:'Asia/Bangkok',day:'numeric',month:'long',year:'numeric'});
  function signatureDate(now=new Date()){
    const parts=Object.fromEntries(thaiDate.formatToParts(now).map(p=>[p.type,p.value]));
    return parts.day+' '+parts.month+' พ.ศ. '+parts.year;
  }
  function updateSignatureDate(){
    const label='วันที่ '+signatureDate();
    for(const report of [mount,mount.paPdfSnapshot]){
      if(report)for(const el of report.querySelectorAll('[data-pa-signature-date]'))el.textContent=label;
    }
  }
  mount.addEventListener('pa:refresh-signature-dates',updateSignatureDate);
  function updateSignerPosition(person){
    const section=mount.querySelector('.pa-signatures');
    if(section?.dataset.reportOwner!==person)return;
    const field=section.querySelector('[data-pa-signature-position]');
    if(field&&signerPositions.get(person))field.textContent='ตำแหน่ง '+signerPositions.get(person);
  }
  function loadSignerPosition(person){
    if(!publicOrigin||typeof window.UnifiedApi?.request!=='function'||signerPositions.has(person)||signerRequests.has(person))return;
    const reply=window.UnifiedApi.request({action:'paReportSignerPosition',selectedName:person});
    signerRequests.set(person,reply);
    reply.then(r=>{
      if(r?.name===person&&typeof r.position==='string'&&r.position.trim()&&r.position.length<=160&&!/[<>]/.test(r.position)){
        signerPositions.set(person,r.position.trim());updateSignerPosition(person);
      }
    }).catch(()=>{}).finally(()=>signerRequests.delete(person));
  }
  const blank=sections.map((topics,i)=>({rows:(i===2?[topics.slice(0,2),topics.slice(2)]:i===12?topics.map(t=>[t]):[topics]).map(group=>({
      agreement:[...group.map(text=>({text,bold:true})),{text:'เป้าหมาย',bold:false}],
      target:[{text:group[group.length-1],bold:true},{text:'เป้าหมาย',bold:false}]
    }))}));
  function pageWidths(widths){
    return Array.isArray(widths)&&widths.length===3&&widths.every(x=>Number.isFinite(x)&&x>=8&&x<=75)&&
      Math.abs(widths.reduce((a,b)=>a+b,0)-100)<=.5?widths:[33,51,16];
  }
  function capPaPhotosByTopic(evidence) {
    if(!(evidence instanceof Map))return evidence;
    const counts=new Map(), capped=new Map();
    for(const [key,items] of evidence){
      const kept=[];
      for(const photo of items){
        if(photo.metadataOnly){kept.push(photo);continue;}
        const topic=photo.topicCode||/^\s*([1-9]\d*(?:\.\d+)*)(?![\d.])/.exec(photo.assignmentLabel||'')?.[1]||key;
        const n=counts.get(topic)||0;
        if(n<6){kept.push(photo);counts.set(topic,n+1);}
      }
      if(kept.length)capped.set(key,kept);
    }
    return capped;
  }
  function renderPages(definitions,template=null,evidenceByTopic=null,preparedWork=null,target=mount){
    evidenceByTopic=capPaPhotosByTopic(evidenceByTopic);
    let paperIdentity;
    target.paPdfSnapshot=null;
    target.dataset.documentMonth=(template?._renderPeriod||reportPeriod()).month;
    target.dataset.renderedOwner=template?.name||'';
    target.dataset.renderedFormat=template?.name&&personalReports?.get(template.name)?.pages===definitions?'personal':'public';
    const pages=document.createDocumentFragment();
    const paperForm=template?.paperForm, sourceWithTargets=paperForm?.version===2;
    if(sourceWithTargets)preparedWork=null;
    const nirReport=Boolean(paperForm&&template.name.normalize('NFC').trim().replace(/\s+/g,' ')==='นิรมล กมลยชาติ');
    const inlinePhotos=new Map(), inlineWork=new Map();
    const numbered=value=>/^\s*([1-9]\d*(?:\.\d+)*)(?![\d.])/u.exec(String(value||''))?.[1];
    let omittedPhotoCount=0;
    if(nirReport&&evidenceByTopic instanceof Map){
      const rowsByKey=new Map(), rowsByCode=new Map();
      for(const def of definitions.flatMap(page=>page.rows)){
        if(def.continued||!def.reportKey||rowsByKey.has(def.reportKey))continue;
        rowsByKey.set(def.reportKey,def);
        const code=numbered(def.agreement[0]?.text);
        if(code)rowsByCode.set(code,[...(rowsByCode.get(code)||[]),def]);
      }
      for(const [key,images] of evidenceByTopic){
        const direct=key.startsWith('report:')?rowsByKey.get(key.slice(7)):null;
        for(const photo of images){
          // The feed is already scoped to the exact employee and month. Route only
          // to the exact assignment row, or its unique numbered parent in this form.
          let def=direct;
          if(!def&&key.startsWith('source:')){
            let code=numbered(photo.assignmentLabel);
            while(code){
              const rows=rowsByCode.get(code);
              if(rows){if(rows.length===1)def=rows[0];break;}
              code=code.includes('.')?code.slice(0,code.lastIndexOf('.')):'';
            }
          }
          if(!def){omittedPhotoCount++;continue;}
          inlinePhotos.set(def.reportKey,[...(inlinePhotos.get(def.reportKey)||[]),photo]);
        }
      }
    }
    target.dataset.paUnmatchedPhotos=String(omittedPhotoCount);
    // Text uses the same numbered task routing as its photos, never a separate UI box.
    const matchingText=(rows,item)=>rows.some(r=>r.description.trim()===item.caption?.trim()&&r.workDate===item.workDate);
    const photosOnly=new Map();
    if(evidenceByTopic)for(const [key,items] of evidenceByTopic){
      const text=preparedWork?.get(key)||[];
      photosOnly.set(key,items.map(photo=>sourceWithTargets||matchingText(text,photo)?{...photo,caption:''}:photo));
    }
    if(nirReport)for(const [key,items] of inlinePhotos){
      const text=preparedWork?.get('report:'+key)||[];
      inlinePhotos.set(key,items.map(photo=>matchingText(text,photo)?{...photo,caption:''}:photo));
    }
    const appendixPhotos=new Map(photosOnly);
    if(sourceWithTargets)for(const page of definitions)for(const row of page.rows){
      if(row.continued||!row.reportKey)continue;
      const key='report:'+row.reportKey, images=photosOnly.get(key)||[];
      if(!images.length)continue;
      inlinePhotos.set(row.reportKey,images.slice(0,2));
      if(images.length>2)appendixPhotos.set(key,images.slice(2));else appendixPhotos.delete(key);
    }
    const combined=new Map(photosOnly);
    if(preparedWork)for(const [key,items] of preparedWork){
      if(key.startsWith('source:'))continue;
      if(paperForm&&key.startsWith('report:'))inlineWork.set(key.slice(7),items);
      else combined.set(key,[...items,...(combined.get(key)||[])]);
    }
    const topicPages=new Map();
    if(nirReport)for(const {rows,widths} of definitions)for(const row of rows){
      const topic=row.reportKey, prior=topicPages.get(topic);
      if(prior){
        prior.rows[0].agreement.push(...(row.continued?row.agreement.slice(1):row.agreement));
        prior.rows[0].target.push(...(row.target||[]));
      }else topicPages.set(topic,{widths,topic,rows:[{...row,agreement:[...row.agreement],target:[...(row.target||[])]}],number:topicPages.size+1});
    }
    const paperAppendix=paperForm&&!nirReport?window.PaPagination.paperEvidenceAppendix(definitions,appendixPhotos):[];
    const evidenceFollowing=new Map();
    if(sourceWithTargets)for(const page of paperAppendix){
      const key=page.topic.slice(7);
      if(!evidenceFollowing.has(key))evidenceFollowing.set(key,[]);
      evidenceFollowing.get(key).push({...page,continuation:true,adjacentEvidence:true});
    }
    const mainLayout=nirReport?[...topicPages.values()]:sourceWithTargets
      ?definitions.flatMap(page=>[page,...page.rows.flatMap(row=>row.continued?[]:(evidenceFollowing.get(row.reportKey)||[]))]).map((page,i)=>({...page,number:i+1}))
      :paperForm?[...definitions.map((p,i)=>({...p,number:i+1})),...paperAppendix]:window.PaPagination.paginate(definitions,combined);
    // For older templates without the exact assignment row, preserve its heading
    // in a continuation page of the report, rather than assigning it to a different task.
    if(preparedWork)for(const [key,items] of preparedWork){
      if(!key.startsWith('source:'))continue;
      const heading=items[0].assignmentLabel;
      const mapped=nirReport?definitions.flatMap(p=>p.rows).filter(row=>!row.continued&&row.reportKey&&numbered(row.agreement[0]?.text)===numbered(heading)):[];
      if(mapped.length===1&&numbered(heading)){
        const dest=mapped[0].reportKey;inlineWork.set(dest,[...(inlineWork.get(dest)||[]),...items]);continue;
      }
      for(const item of items){
        const chars=Array.from(item.description);
        while(chars.length){
          const summary=chars.splice(0,520).join('');
          mainLayout.push({topic:key,number:mainLayout.length+1,evidence:true,rows:[{agreement:[{text:heading,bold:true}],target:[{text:summary,bold:false}]}]});
        }
      }
    }
    const layout=nirReport?mainLayout:[...mainLayout,...window.PaPagination.sourceEvidenceAppendix(photosOnly,mainLayout.length)];
    layout.forEach(({rows,widths,topic,continuation,photos,captionOnly,evidence,number,appendix,group,adjacentEvidence},i)=>{
    const page=node('article',{class:'pa-paper'+(paperForm&&!(i===0&&nirReport)?' pa-paper-personal-source':''),'aria-label':'หน้า '+number,'data-topic':topic||'', 'data-continuation':String(Boolean(continuation))});
    if(i===0&&nirReport)page.classList.add('pa-nir-first-page');
    if(i===0&&sourceWithTargets)page.classList.add('pa-structured-first-page');
    if(i===0&&paperForm&&!nirReport){
      if(sourceWithTargets)page.append(node('img',{class:'pa-paper-logo',src:'assets/report-reference/logo-MU_blackwhite.png',alt:'ตรามหาวิทยาลัยมหิดล'}));
      const heading=node('div',{class:'pa-source-cover'});
      if(!sourceWithTargets)heading.append(node('div',{class:'pa-source-annex'},'เอกสารแนบท้าย 2'));
      heading.append(node('h3',{class:'pa-paper-title'},'แบบติดตามผลการปฏิบัติงาน'),node('p',{class:'pa-paper-period'},(template?._renderPeriod||reportPeriod()).label.replace('ประจำเดือน','รอบการประเมินเดือน')),
        node('strong',{},'ส่วนที่ 1 ข้อมูลของผู้รับการประเมิน'));
      paperIdentity=node('div',{class:'pa-paper-name'},'ชื่อผู้รับการประเมิน: '+(sourceWithTargets?paperForm.fullName:template.name));
      paperIdentity.dataset.sourceName=paperForm.fullName;
      const fields=node('div',{class:'pa-source-identity'});
      fields.append(paperIdentity);
      fields.append(node('div',{},'ตำแหน่ง '+paperForm.position));
      if(!sourceWithTargets)fields.append(node('div',{},'สังกัดภาควิชา '+paperForm.unit),node('div',{},'คณะ / เทียบเท่า '+paperForm.division));
      heading.append(fields);
      if(!sourceWithTargets)heading.append(node('p',{class:'pa-source-guide'},'ส่วนที่ 2 รายงานความก้าวหน้าผลการปฏิบัติงานตามข้อตกลงการปฏิบัติงาน : ให้ผู้รับการประเมินรายงานความก้าวหน้าของภาระงานที่ทำข้อตกลงการปฏิบัติงาน โดยเทียบกับตัวชี้วัดเป้าหมายผลสำเร็จของภาระงานตามเกณฑ์การประเมิน หากมีปัญหา/อุปสรรคให้ระบุรายละเอียด พร้อมให้ผู้รับการประเมินและผู้บังคับบัญชาชั้นต้นลงลายมือชื่อไว้ด้วย'));
      page.append(heading);
    }else if(i===0){
      paperIdentity=node('div',{class:'pa-paper-name'},'ชื่อผู้รับการประเมิน: ____________________');
      page.append(node('img',{class:'pa-paper-logo',src:'assets/report-reference/logo-MU_blackwhite.png',alt:'ตรามหาวิทยาลัยมหิดล'}));
      const cover=node('div',{class:'pa-paper-cover-line'});
      cover.append(node('h3',{class:'pa-paper-title'},template?.title||'รายงานความก้าวหน้าการปฏิบัติงาน'),node('span',{class:'pa-paper-period'},(template?._renderPeriod||reportPeriod()).label));
      if(nirReport)paperIdentity.dataset.sourceName=paperForm.fullName;
      if(nirReport)paperIdentity.textContent='ชื่อผู้รับการประเมิน: '+paperForm.fullName;
      page.append(cover,paperIdentity);
    }
    if(appendix)page.append(node('h3',{class:'pa-paper-title'},adjacentEvidence?'ภาพหลักฐานต่อเนื่อง':'ภาคผนวกภาพหลักฐาน'));
    const cols=node('colgroup');
    pageWidths(widths).forEach(width=>{const col=node('col');col.style.width=width+'%';cols.append(col);});
    const head=node('thead'), headRow=node('tr');
    titles.forEach(t=>headRow.append(node('th',{scope:'col'},t)));
    head.append(headRow);
    const body=node('tbody');
    rows.forEach(def=>{
      const row=node('tr'), task=node('td'), progress=node('td'), issues=node('td');
      if(group)task.append(node('strong',{class:'pa-agreement-group'},group));
      def.agreement.forEach(line=>task.append(node(line.bold?'strong':'div',{},line.text)));
      (def.target||[]).forEach(line=>progress.append(node(line.bold?'strong':'div',{},line.text)));
      if(sourceWithTargets&&!appendix)progress.append(node('strong',{},'ผลการดำเนินงาน / หลักฐานประกอบ'));
      if(paperForm&&!appendix&&!def.continued&&def.reportKey){
        for(const line of inlineWork.get(def.reportKey)||[]){
          const item=node('div',{class:'pa-report-detail'},line.description);
          item.style.whiteSpace='pre-wrap';progress.append(item);
        }
      }
      const rowPhotos=(nirReport||sourceWithTargets&&!appendix)?(def.continued?[]:(inlinePhotos.get(def.reportKey)||[])):(paperForm&&!appendix?[]:(photos||[]));
      if(evidence||paperForm){
        const proof=node('div',{class:'pa-proof','data-count':String(rowPhotos.length),role:'group','aria-label':'พื้นที่ภาพหลักฐาน'});
        if(captionOnly)progress.append(node('div',{class:'pa-proof-caption'},captionOnly));
        if(rowPhotos.length){
          const geometry=window.PaPagination.photoSlot(rowPhotos.length);
          const validWidths=pageWidths(widths), maxWidth=258*validWidths[1]/validWidths.reduce((a,b)=>a+b,0)-3.175;
          Object.entries({'--pa-proof-width':Math.min(geometry.widthMm,maxWidth),'--pa-proof-height':geometry.heightMm,'--pa-proof-gap':window.PaPagination.PHOTO_LAYOUT.gapMm})
            .forEach(([key,value])=>proof.style.setProperty(key,(value/258*100)+'cqw'));
          if(nirReport){
            const columns=rowPhotos.length>10?3:Math.min(2,rowPhotos.length);
            proof.style.cssText='display:grid;grid-template-columns:repeat('+columns+',minmax(0,1fr));gap:3px;align-items:start;justify-items:center';
            proof.style.setProperty('--pa-nir-photo-height',Math.min(14,(i===0?35:43)/rows.length/Math.ceil(rowPhotos.length/columns))+'cqw');
          }
          rowPhotos.forEach((photo,i)=>{
            const item=node('figure',{class:'pa-proof-item'});
            if(photo.caption)item.append(node('figcaption',{class:'pa-proof-caption'},photo.caption));
            if(photo.drivePreview){
              const id=/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,100})\/view$/.exec(photo.driveViewer)?.[1];
              if(!id)return;
              const frame=node('img',{src:'https://drive.google.com/thumbnail?id='+id+'&sz=w1000',alt:'ภาพหลักฐาน '+(i+1),loading:'lazy',decoding:'async',referrerpolicy:'no-referrer'});
              const hint=node('span',{class:'pa-proof-load-error',role:'status',hidden:''},'แสดงรูปนี้ไม่ได้ ตรวจสิทธิ์หรือลองเปิดใน Google Drive');
              frame.addEventListener('error',()=>{hint.hidden=false;});
              const open=node('a',{class:'pa-proof-drive-link',href:photo.driveViewer,target:'_blank',rel:'noopener noreferrer'},'เปิดรูปใน Google Drive');
              item.classList.add('pa-proof-drive');item.append(frame,open,hint);
            }else item.append(node('img',{src:photo.src,alt:'ภาพหลักฐาน '+(i+1)}));
            if(nirReport){
              item.style.cssText='width:100%;max-width:22cqw;min-width:0';
              const thumb=item.querySelector('img');
              if(thumb)thumb.style.cssText='height:var(--pa-nir-photo-height);max-height:var(--pa-nir-photo-height);object-fit:contain';
            }
            proof.append(item);
          });
        }
        progress.append(proof);
      }
      row.append(task,progress,issues);body.append(row);
    });
    const table=node('table');table.append(cols,head,body);
    if(page.classList.contains('pa-nir-first-page'))table.style.height='55%';
    page.append(table,node('footer',{class:'pa-paper-foot'},String(number)));
    pages.append(page);
  });
    if(template?.name&&pages.lastElementChild){
      let last=sourceWithTargets?pages.children[mainLayout.length-1]:paperForm?pages.children[(nirReport?topicPages.size:definitions.length)-1]:pages.lastElementChild;
      if(!paperForm&&(last.querySelector('.pa-proof-item')||last.querySelectorAll('tbody td > :not(.pa-proof)').length>12)){
        last=node('article',{class:'pa-paper pa-signature-only','aria-label':'หน้าลงนาม','data-topic':'signature','data-continuation':'false'});
        last.append(node('footer',{class:'pa-paper-foot'},String(layout.length+1)));pages.append(last);
      }
      const signatures=node('section',{class:'pa-signatures','aria-label':'ส่วนลงนาม'});
      signatures.dataset.reportOwner=template.name;
      const ownerPosition=paperForm?.position||signerPositions.get(template.name)||window.HubStaffByName?.(template.name)?.position||'';
      const ownerName=paperForm?.fullName||(template.name==='กรรณิการ์ ศรีราณี'?'นางสาวกรรณิการ์ ศรีราณี':template.name);
      const signers=[
        ['ผู้รับการประเมิน',ownerName,ownerPosition,true],
        [paperForm?'ผู้ประเมิน (ผู้บังคับบัญชาชั้นต้น)':'ผู้ประเมิน',sourceWithTargets?'': 'นายมนัสชาย ประเดิมชัย',sourceWithTargets?'':'หัวหน้างานภูมิทัศน์และสิ่งแวดล้อม',false]
      ];
      for(const [role,person,position,owner] of signers){
        const signer=node('div',{class:'pa-signature-person'});
        if(sourceWithTargets){
          const printedName=owner?person.replace(/^(?:นางสาว|นาย|นาง)\s*/u,''):'';
          const signLine=printedName?'ลงชื่อ '+printedName+' '+role:'ลงชื่อ ........................................................ '+role;
          signer.append(node('div',{'data-pa-signature-fixed':''},signLine));
          if(printedName&&position)signer.append(node('div',{'data-pa-signature-fixed':''},'ตำแหน่ง '+position));
          if(!printedName)signer.append(node('div',{'data-pa-signature-fixed':''},'('+(person||'........................................................')+')'));
          signer.append(node('div',{'data-pa-signature-fixed':'','data-pa-signature-date':''},'วันที่ '+signatureDate()));
          signatures.append(signer);continue;
        }
        signer.append(node('div',{'data-pa-signature-fixed':''},'ลงชื่อ '+person+' '+role),node('div',{'data-pa-signature-fixed':''},'('+person+')'),
          node('div',owner?{'data-pa-signature-fixed':'','data-pa-signature-position':''}:{'data-pa-signature-fixed':''},'ตำแหน่ง '+(position||'__________________________________')),
          node('div',{'data-pa-signature-fixed':'','data-pa-signature-date':''},'วันที่ '+signatureDate()));
        signatures.append(signer);
      }
      last.querySelector('.pa-paper-foot').before(signatures);
    }
    if(paperIdentity&&template?.name&&!paperIdentity.dataset.sourceName)paperIdentity.textContent='ชื่อผู้รับการประเมิน: '+template.name;
    target.replaceChildren(pages);
    if(target!==mount)return;
    identity=paperIdentity;
    if(template?.name&&!template?.paperForm?.position)loadSignerPosition(template.name);
    window.PaDraft?.activate(mount,template?.name?template.name+"|"+target.dataset.documentMonth:"");
    target.closest('.pa-paper-view')?.setAttribute('aria-label','ตัวอย่างแบบรายงาน PA '+layout.length+' หน้า');
  }

  const options=document.getElementById('pa-layout-options');
  const normal=value=>String(value).normalize('NFC').trim().replace(/\s+/gu,' ');
  const privateOrigin=location.origin==='http://127.0.0.1:5500';
  const publicOrigin=location.origin==='https://oppemu.github.io'&&/^\/(?:Landscape-and-Environment-Section|oppe-pa-download)(?:\/|$)/.test(location.pathname);
  const catalogUrl='https://oppemu.github.io/Landscape-and-Environment-Section/assets/pa-public-catalog.json';
  let publicCatalog=null,catalogPending=null,catalogFailed=false;
  function decodePublicCatalog(data){
    const byName=new Map();
    const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===keys;
    const runs=(list,required)=>Array.isArray(list)&&(!required||list.length>0)&&list.length<=24&&list.every(run=>
      fields(run,'bold,text')&&typeof run.bold==='boolean'&&typeof run.text==='string'&&run.text.trim()&&run.text.length<=900&&
      !/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(run.text));
    if(!fields(data,'templates,version')||data.version!==1||!Array.isArray(data.templates)||!data.templates.length||data.templates.length>100)throw Error('Invalid PA catalog');
    for(const entry of data.templates){
      if(!fields(entry,'displayName,native')||!safeName(entry.displayName)||/[<>]/.test(entry.displayName)||!fields(entry.native,'pages'))throw Error('Invalid PA profile');
      const {pages}=entry.native;
      if(!Array.isArray(pages)||!pages.length||pages.length>32||pages.some(page=>
        !fields(page,'rows,widths')||pageWidths(page.widths)!==page.widths||
        !Array.isArray(page.rows)||!page.rows.length||page.rows.length>8||page.rows.some(row=>
          !fields(row,'agreement,target')||!runs(row.agreement,true)||!runs(row.target,false))))throw Error('Invalid PA page');
      const displayName=normal(entry.displayName);
      if(!displayName||byName.has(displayName))throw Error('Duplicate PA profile');
      byName.set(displayName,pages);
    }
    return byName;
  }
  function loadPublicCatalog(){
    if(!publicOrigin||location.hash!=='#pa-online'||publicCatalog||catalogPending||catalogFailed)return;
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),4000);
    catalogPending=fetch(catalogUrl,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:ctl.signal})
      .then(r=>{if(!r.ok)throw Error('PA catalog unavailable');return r.json();})
      .then(data=>{
        publicCatalog=decodePublicCatalog(data);
        if(location.hash!=='#pa-online')return;
        if(selectedName&&!mount.dataset.renderedOwner&&publicCatalog.has(selectedName))void selectTemplate(selectedName);
        else if(document.activeElement===name)show();
      })
      .catch(()=>{catalogFailed=true;if(location.hash==='#pa-online'&&document.activeElement===name)show();}).finally(()=>{
        clearTimeout(timer);catalogPending=null;
        if(location.hash==='#pa-online'&&selectedName&&!mount.dataset.renderedOwner&&!personalPending)
          setAvailability(false,'พบชื่อแล้ว แต่ยังไม่มีเอกสาร PA ที่บัญชีนี้ดาวน์โหลดได้');
      });
  }
  const savedKey='waste-pa-landscape-names-v1';
  let localNames=[], pending, lastFailure=0;
  const safeName=value=>typeof value==='string'&&value.length<=120&&value.length>0&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069,@;\t|]/.test(value);
  if(privateOrigin)try{const saved=JSON.parse(window.localStorage.getItem(savedKey)||'[]');if(Array.isArray(saved)&&saved.length<=300&&saved.every(safeName)) localNames=saved;}catch(_){}
  const status=document.getElementById('pa-template-status'), download=document.getElementById('pa-layout-download');
  const printButton=document.getElementById('pa-layout-print');
  let personalReports=null,personalPending=null,personalRetryAfter=0;
  function decodePersonalCatalog(data){
      if(data?.version!==2||!Array.isArray(data.items)||data.items.length>8)throw Error('Invalid PA report catalog');
      const entries=new Map();for(const item of data.items){
        if(!safeName(item?.name)||/[<>]/u.test(item.name)||entries.has(item.name)||typeof item.reporting!=='boolean'||!Array.isArray(item.topics)||!item.topics.length||item.topics.length>60)throw Error('Invalid PA profile');
        const unique=new Set();
        for(const t of item.topics){
          if(typeof t?.key!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(t.key)||unique.has(t.key)||typeof t.label!=='string'||!t.label.trim()||t.label.length>240||/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(t.label))throw Error('Invalid PA topic');
          unique.add(t.key);
        }
        const heading=t=>/^\d+(?:\.\d+)+/.exec(t.label)?.[0];
        let pages=item.topics.map(t=>({rows:[{agreement:[{text:t.label,bold:true,reportKey:t.key}],target:[]}]})), paperForm=null;
        if(item.paperForm?.version===2){
          const form=item.paperForm, fields=['fullName','position','unit','division'];
          const text=t=>typeof t==='string'&&t.trim()===t&&t.length>0&&t.length<=240&&!/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(t);
          if(fields.some(k=>!text(form[k]))||!Array.isArray(form.pages)||form.pages.length!==item.topics.length)throw Error('Invalid source form');
          const byKey=new Map(item.topics.map(t=>[t.key,t])),seen=new Set();
          pages=form.pages.map(r=>{
            const t=byKey.get(r?.key);
            if(!t||seen.has(t.key)||!text(r.group)||!Array.isArray(r.notes)||r.notes.length>12||!r.notes.every(text)||!Array.isArray(r.targets)||!r.targets.length||r.targets.length>12||!r.targets.every(text))throw Error('Invalid source row');
            seen.add(t.key);
            return {widths:[33,51,16],topic:t.key,group:r.group,mediaBatch:8,rows:[{reportKey:t.key,agreement:[{text:t.label,bold:true,reportKey:t.key},...r.notes.map(text=>({text,bold:false}))],target:r.targets.map(text=>({text,bold:/^เป้าหมาย /.test(text)}))}]};
          });
          paperForm=form;
        }else if(item.paperForm?.version===1){
          const form=item.paperForm, fields=['fullName','position','unit','division','reviewer','reviewerPosition'];
          const text=t=>typeof t==='string'&&t.length>0&&t.length<=240&&!/[<>]/.test(t);
          if(fields.some(k=>!text(form[k]))||!Array.isArray(form.pages)||form.pages.length!==7)throw Error('Invalid source form');
          const byCode=new Map(item.topics.map(t=>[heading(t),t]));
          const grouped=new Set();
          pages=form.pages.map(p=>({widths:[29,51,20],rows:p.map(r=>{
            const t=byCode.get(r.code);if(!t||!Array.isArray(r.notes)||r.notes.length>12||!r.notes.every(text)||typeof r.continued!=='boolean')throw Error('Invalid source row');
            if(!r.continued)grouped.add(t.key);
            const notes=r.notes.map(text=>({text,bold:false}));
            const agreement=r.continued?[{text:r.code+' (ต่อ)',bold:true}]:[{text:t.label,bold:true,reportKey:t.key},...notes];
            return {agreement,target:[],reportKey:t.key,continued:r.continued};
          })}));
          if(grouped.size!==item.topics.length)throw Error('Incomplete source form');
          paperForm=form;
        }
        entries.set(item.name,{pages,reporting:item.reporting,paperForm});
      }
    return entries;
  }
  function loadPersonalReports(){
    if(!publicOrigin||location.hash!=='#pa-online'||personalReports||personalPending||Date.now()<personalRetryAfter||typeof window.UnifiedApi?.request!=='function')return;
    personalPending=window.UnifiedApi.request({action:'paPersonalBlankReportCatalog'}).then(data=>{
      const entries=decodePersonalCatalog(data);
      personalReports=entries;
      if(location.hash==='#pa-online'){
        if(selectedName&&entries.has(selectedName)&&!personalReportsPreviouslyRendered())void selectTemplate(selectedName);
        else if(document.activeElement===name)show();
      }
    }).catch(()=>{personalRetryAfter=Date.now()+10000;}).finally(()=>{personalPending=null;if(location.hash==='#pa-online'&&selectedName&&!mount.dataset.renderedOwner&&!catalogPending)setAvailability(false,'พบชื่อแล้ว แต่ยังไม่มีเอกสาร PA ที่บัญชีนี้ดาวน์โหลดได้');});
  }
  if(!publicOrigin)renderPages(blank);
  else setAvailability(false,'พิมพ์ชื่อและเลือกต้นแบบ PA ที่พบ');
  let selectedName='',templateAbort,epoch=0,printing=false;
  const clearPrint=()=>{document.body.classList.remove('pa-print-active');printing=false;};
  addEventListener('afterprint',clearPrint);
  addEventListener('beforeprint',updateSignatureDate);
  printButton?.addEventListener('click',async()=>{
    if(printing||location.hash!=='#pa-online'||mount.dataset.templateAvailable!=='true')return;
    const choice=epoch;
    printing=true;
    const images=[...mount.querySelectorAll('.pa-proof-item img')];
    if(images.length){
      images.forEach(image=>{image.loading='eager';});
      let timer;
      const decoded=await Promise.race([Promise.all(images.map(async image=>{
        try{await image.decode();return image.naturalWidth>0;}catch(_){return false;}
      })).then(states=>states.every(Boolean)),new Promise(ok=>{timer=setTimeout(()=>ok(false),7000);})]);
      clearTimeout(timer);
      if(epoch!==choice||location.hash!=='#pa-online'){clearPrint();return;}
      if(!decoded){clearPrint();setAvailability(true,'รูปยังไม่พร้อมพิมพ์ กรุณากดบันทึก PDF ใหม่');return;}
    }
    const pendingPosition=signerRequests.get(selectedName);
    if(pendingPosition){let timer;await Promise.race([pendingPosition.catch(()=>{}),new Promise(r=>{timer=setTimeout(r,4500);})]);clearTimeout(timer);}
    if(epoch!==choice||location.hash!=='#pa-online'){clearPrint();return;}
    updateSignatureDate();
    document.body.classList.add('pa-print-active');
    try{window.print();}catch(_){clearPrint();}
  });
  function clearPreparedPaWork(){
    delete mount.dataset.preparedPaState;
  }
  function invalidate(){
    clearPreparedPaWork();
    const wasSelected=Boolean(selectedName);
    if(download)download.textContent='ดาวน์โหลด PDF (ไม่รวมรูป)';
    epoch++; templateAbort?.abort();templateAbort=null;selectedName='';
    mount.dataset.templateAvailable='';
    if(publicOrigin&&download)download.hidden=false;
    if(publicOrigin){delete mount.dataset.renderedOwner;mount.replaceChildren();mount.paPdfSnapshot=null;setAvailability(false,'พิมพ์ชื่อและเลือกต้นแบบ PA ที่พบ');return;}
    if(wasSelected)renderPages(blank);
    if(status){status.hidden=true;status.textContent='';}
    if(download)download.disabled=false;
    if(printButton)printButton.disabled=false;
  }
  function setTemplateOnly(message){
    const first=mount.querySelector('.pa-paper-name');
    if(first&&!first.closest('.pa-nir-first-page,.pa-structured-first-page')&&!mount.querySelector('.pa-paper-template-notice'))first.after(node('div',{class:'pa-paper-name pa-paper-template-notice'},'เฉพาะแบบ PA • ไม่รวมข้อมูลรายงานปฏิบัติงาน'));
    setAvailability(true,message);
  }
  function setAvailability(available,message){
    mount.dataset.templateAvailable=available?'true':'false';
    if(download)download.disabled=!available;
    if(printButton)printButton.disabled=!available;
    if(status){status.hidden=!message;status.textContent=message;}
  }
  function setDocumentName(value){if(!identity||identity.dataset.paDraftEdited==='true')return;identity.textContent='ชื่อผู้รับการประเมิน: '+(identity.dataset.sourceName||value);}
  async function selectTemplate(value){
    invalidate();
    selectedName=value;
    const turn=epoch, selectedPeriod=reportPeriod();
    mount.dataset.templateAvailable='false';
    if(download)download.disabled=true;
    if(printButton)printButton.disabled=true;
    if(publicOrigin){
      const personal=personalReports?.get(value);
      if(personal){
        renderPages(personal.pages,{name:value,pages:personal.pages,_renderPeriod:selectedPeriod,paperForm:personal.paperForm});setDocumentName(value);
        setAvailability(true,personal.reporting?'กำลังอ่านรูปจากรายงาน':'แบบรายงานเปล่า ยังไม่พบประวัติการส่งรายงานของชื่อนี้');
        void loadSelectedPhotoMedia(value,personal.pages,selectedPeriod,turn,personal.paperForm);
        return;
      }
      const pages=publicCatalog?.get(value);
      if(!pages){
        // Show the new selection right away without creating a printable or misleading report.
        mount.append(node('p',{class:'pa-paper-name'},value+' · '+(selectedPeriod.label||viewPeriod.value)));
        setAvailability(false,(personalPending||catalogPending)?'กำลังเปิดแบบรายงาน…':'พบชื่อแล้ว แต่ยังไม่มีเอกสาร PA ที่บัญชีนี้ดาวน์โหลดได้');
        return;
      }

      renderPages(pages,{name:value,pages,_renderPeriod:selectedPeriod});setDocumentName(value);
      setTemplateOnly('แบบเปล่าสาธารณะ ไม่รวมผลการประเมินหรือหลักฐาน');
      void loadSelectedPhotoMedia(value,pages,selectedPeriod,turn);
      return;
    }
    if(!privateOrigin){setAvailability(false,'ยังไม่มีต้นแบบ PA ของชื่อนี้ในเว็บที่เปิดอยู่');return;}
    setAvailability(false,'กำลังอ่านต้นแบบ PA ของบุคลากร');
    const ctl=new AbortController();templateAbort=ctl;
    const timer=setTimeout(()=>ctl.abort(),4000);
    try{
      const r=await fetch('http://127.0.0.1:17843/pa-template',{
        method:'POST',headers:{'Content-Type':'application/json','X-Waste-PA-Local':'names-v1'},
        body:JSON.stringify({name:value}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal
      });
      if(epoch!==turn||location.hash!=='#pa-online')return;
      if(r.status===404){setAvailability(false,'ยังไม่มีต้นแบบที่ยืนยันว่าเป็นของชื่อนี้');return;}
      if(!r.ok)throw Error('local PA source unavailable');
      const data=await r.json();
      if(epoch!==turn||location.hash!=='#pa-online')return;
      const isLines=array=>Array.isArray(array)&&array.length<=24&&array.every(line=>typeof line?.text==='string'&&line.text.length>0&&line.text.length<=900&&typeof line.bold==='boolean');
      if(data?.version!==1||data.name!==value||!Array.isArray(data.pages)||!data.pages.length||data.pages.length>32||data.pages.some(page=>!Array.isArray(page?.rows)||!page.rows.length||page.rows.length>8||page.rows.some(row=>!isLines(row?.agreement)||!row.agreement.length||!isLines(row.target||[]))))throw Error('invalid PA template');
      data._renderPeriod=selectedPeriod;
      renderPages(data.pages,data);setDocumentName(value);
      const publicSummary=window.HubConfig?.paPublicSummaryEnabled===true;
      const verified=window.HubConfig?.paVerifiedEvidenceEnabled===true;
      const protectedDrive=!publicSummary&&!verified&&privateOrigin&&typeof window.UnifiedApi?.request==='function';
      if((!publicSummary&&!verified&&!protectedDrive)||!window.isSecureContext){setAvailability(true,'');return;}
      setAvailability(false,publicSummary?'กำลังอ่านสรุปรายงานที่ผู้รายงานระบุ':'กำลังอ่านรายงานการปฏิบัติงานที่ยืนยันสิทธิ์แล้ว');
      clearTimeout(timer);
      const evidenceTimer=setTimeout(()=>ctl.abort(),12000);
      try{
        let loaded;
        if(publicSummary){
          const endpoint=window.UnifiedApi.endpoint();
          loaded=await window.UnifiedApi.request({action:'paWorkReportPublicEvidence',selectedName:value,month:data._renderPeriod.month},endpoint);
        }else if(protectedDrive){
          const endpoint=window.UnifiedApi.endpoint();
          let privateTimer;
          try{
            const timedOut=new Promise((_,reject)=>{privateTimer=setTimeout(()=>reject(Error('PA private metadata timeout')),12000);});
            loaded=await Promise.race([window.UnifiedApi.request({action:'paWorkReportPrivateEvidence',selectedName:value,month:data._renderPeriod.month},endpoint),timedOut]);
          }finally{clearTimeout(privateTimer);}
        }else{
          const endpoint=new URL('./api/pa/report-evidence',location.href);
          endpoint.searchParams.set('month',data._renderPeriod.month);
          const result=await fetch(endpoint,{credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:ctl.signal});
          if(epoch!==turn||location.hash!=='#pa-online')return;
          if(!result.ok||!/^application\/json(?:;|$)/i.test(result.headers.get('Content-Type')||''))throw Error('evidence access');
          loaded=await result.json();
        }
        if(epoch!==turn||location.hash!=='#pa-online')return;
        const evidence=window.PaEvidence.group(loaded,{month:data._renderPeriod.month,displayName:value,pages:data.pages,publicSummary:publicSummary||protectedDrive});
        renderPages(data.pages,data,evidence);setDocumentName(value);setAvailability(true,'');
        if(protectedDrive&&evidence.size){
          if(printButton)printButton.disabled=true;
          try{await renderDrivePhotos(evidence,data,value,turn);}
          catch(_){if(epoch===turn&&location.hash==='#pa-online')setAvailability(true,'โหลดรูปไม่ได้ แต่ยังดาวน์โหลดรายงานเฉพาะข้อความได้');}
        }

       }catch(error){
         if(epoch===turn&&location.hash==='#pa-online'){
           if(publicSummary||protectedDrive)setTemplateOnly(error?.code==='PA_WORK_LIMIT'?'รายงานเดือนนี้เกินจำนวนที่แสดงได้ ดาวน์โหลดได้เฉพาะแบบ PA':'ยังโหลดข้อมูลรายงานของเดือนนี้ไม่ได้ ดาวน์โหลดได้เฉพาะแบบ PA');
           else setAvailability(false,'ยังยืนยันข้อมูลรายงานของเดือนนี้ไม่ได้ จึงยังดาวน์โหลดไม่ได้');
         }
       }
      finally{clearTimeout(evidenceTimer);}
    }catch(_){if(epoch===turn&&location.hash==='#pa-online')setAvailability(false,'เปิดต้นแบบ PA ไม่สำเร็จ กรุณาลองเลือกชื่ออีกครั้ง');}
    finally{clearTimeout(timer);if(epoch===turn)templateAbort=null;}
  }

  const evidenceRequests=new Map();
  function requestEvidence(api,key,value,month,endpoint,pages,current,onBatch){
    if(evidenceRequests.has(key))return evidenceRequests.get(key);
    const pending=window.PaEvidence.monthlyPhotoMedia(async (offset,snapshot)=>{
      const payload={action:'paWorkReportPhotoMedia',selectedName:value,month,
        photoPageVersion:2,includeWorkDetails:pages[0]?.mediaBatch!==8,photoOffset:offset,photoSnapshot:snapshot,...(pages[0]?.mediaBatch===8?{photoBatch:8}:{})};
      const isTransient=err=>{
        if(err?.code)return ['OUTCOME_UNCERTAIN','CONNECT_TIMEOUT','TIMEOUT','NETWORK_ERROR'].includes(err.code);
        return err?.name==='TimeoutError'||err?.name==='AbortError'||
          (err instanceof TypeError&&/fetch|network|failed to load/i.test(err.message));
      };
      for(let attempt=0;attempt<2;attempt++){
        try{return await api.request(payload,endpoint,45000);}
        catch(err){
          if(attempt===1||!current()||!isTransient(err))throw err;
          await new Promise(resolve=>setTimeout(resolve,350));
          if(!current())throw err;
        }
      }
    },{month,displayName:value,pages,continueLoading:current,onBatch}).finally(()=>{
      if(evidenceRequests.get(key)===pending)evidenceRequests.delete(key);
    });
    evidenceRequests.set(key,pending);return pending;
  }
  function paintEvidence(pages,data,decoded,complete,prepared=null){
    renderPages(pages,data,decoded,prepared);setDocumentName(data.name);
    const cover=mount.querySelector('.pa-paper-name');
    if(cover&&!cover.closest('.pa-nir-first-page,.pa-structured-first-page'))cover.after(node('div',{class:'pa-paper-template-notice'},complete?'แบบ PA พร้อมรูปประกอบงาน ไม่รวมผลประเมิน':'คำเตือน: รูปหลักฐานเดือนนี้แสดงไม่ครบ • ไม่รวมผลประเมิน'));
    if(download){download.disabled=true;download.hidden=true;}
  }
  // Verified report previews stay in this tab only. Never persist PA photos or
  // details to a public file, service worker, or browser storage.
  const paMonths=new Map(), monthJobs=new Map(), preparedText=new Map(), textJobs=new Map(), monthTtl=900000, monthByteLimit=64000000;
  let monthBytes=0, monthSession=0, warmTimer, monthJobId=0;
  function forgetMonth(key){
    const data=paMonths.get(key); if(data){monthBytes-=data.size;paMonths.delete(key);}
  }
  function clearMonths(){
    clearPreparedPaWork();
    monthSession++;clearTimeout(warmTimer);monthJobs.clear();textJobs.clear();preparedText.clear();monthBytes=0;paMonths.clear();
  }
  function readyMonth(key){
    const data=paMonths.get(key);
    if(!data)return null;
    if(Date.now()>=data.expires){forgetMonth(key);return null;}
    paMonths.delete(key);paMonths.set(key,data);return data;
  }
  function rememberMonth(key,data,month){
    if(!data.complete&&!data.decoded.size)return;
    let size=0;
    for(const refs of data.decoded.values())for(const ref of refs)size+=ref.src.length+2*(ref.caption?.length||0);
    if(size>monthByteLimit)return;
    forgetMonth(key);
    for(const [k,v] of paMonths)if(Date.now()>=v.expires)forgetMonth(k);
    while(paMonths.size>=6||monthBytes+size>monthByteLimit)forgetMonth(paMonths.keys().next().value);
    const fresh=month===window.PaEvidence.period(new Date(),0).month;
    const expires=Date.now()+(!data.complete?300000:(fresh||!data.count?120000:monthTtl));
    paMonths.set(key,{...data,size,expires});monthBytes+=size;
  }
  async function decodeMonth(result,decodingBySource){
    if(!result.count)return {decoded:new Map(), count:0, complete:result.complete};
    const images=[...result.photos.values()].flat(), ready=new Set();
    let decodeTimer;
    await Promise.race([Promise.allSettled(images.map(async ref=>{
      let decode=decodingBySource.get(ref.src);
      if(!decode){
        decode=(async()=>{
          const image=new Image();
          image.src=ref.src;await image.decode();
          return Boolean(image.naturalWidth&&image.naturalHeight&&image.naturalWidth*image.naturalHeight<=20000000);
        })();
        decodingBySource.set(ref.src,decode);
      }
      if(await decode)ready.add(ref);
    })),new Promise(resolve=>{decodeTimer=setTimeout(resolve,7000);})]);
    clearTimeout(decodeTimer);
    const decoded=new Map();
    for(const [where,refs] of result.photos){const keep=refs.filter(ref=>ready.has(ref));if(keep.length)decoded.set(where,keep);}
    return {decoded,count:result.count,complete:result.complete&&ready.size===images.length};
  }
  const cacheKey=(endpoint,value,month,pages)=>JSON.stringify([endpoint,paProfileName(),value,month,personalReports?.get(value)?.pages===pages?'personal':'public']);
  function personalReportsPreviouslyRendered(){return mount.dataset.renderedOwner===selectedName&&mount.dataset.renderedFormat==='personal';}
  function readyText(key,pages){
    const item=preparedText.get(key);
    if(!item)return null;
    if(item.expires<=Date.now()){preparedText.delete(key);return null;}
    return item.pages===pages?item.work:null;
  }
  function loadText(api,endpoint,value,pages,month,key,session){
    const existing=textJobs.get(key);
    if(existing?.pages===pages)return existing.promise;
    // Limit memory and prevent stale requests from repopulating it after a profile change.
    if(textJobs.size>=3)textJobs.delete(textJobs.keys().next().value);
    const entry={pages};
    textJobs.set(key,entry);
    entry.promise=api.request({action:'paWorkReportPhotoMedia',selectedName:value,month,photoPageVersion:2,
      includeWorkDetails:true,preparedTextOnly:true},endpoint,8000).then(raw=>{
      if(textJobs.get(key)!==entry||monthSession!==session||document.hidden||location.hash!=='#pa-online'||api.endpoint()!==endpoint)return null;
      const work=window.PaEvidence.preparedWork(raw,{month,displayName:value,pages});
      if(!work)return null;
      const chars=raw.items.reduce((n,r)=>n+r.workDetails.length+r.assignmentLabel.length,0);
      if(chars<=250000){
        preparedText.delete(key);
        if(preparedText.size>=12)preparedText.delete(preparedText.keys().next().value);
        preparedText.set(key,{work,pages,expires:Date.now()+(work.size?120000:45000)});
      }
      return work;
    }).finally(()=>{if(textJobs.get(key)===entry)textJobs.delete(key);});
    return entry.promise;
  }
  function loadMonth(api,endpoint,value,pages,month,key,session,onProgress){
    const existing=monthJobs.get(key);
    if(existing){
      if(onProgress){
        existing.listeners.add(onProgress);
        if(existing.partial)onProgress(existing.partial);
      }
      return existing.work;
    }
    // Keep requests for the current and immediately previous selection; do
    // not make rapid month switches fan out into unbounded Drive reads.
    if(monthJobs.size>=2)monthJobs.delete(monthJobs.keys().next().value);
    const job={listeners:new Set(onProgress?[onProgress]:[])};
    const isActive=()=>monthJobs.get(key)===job&&monthSession===session&&!document.hidden&&
      location.hash==='#pa-online'&&api.endpoint()===endpoint;
    monthJobs.set(key,job);
    const decoded=new Map(),decodingBySource=new Map();
    function deliver(result){
      if(!isActive())return;
      for(const [k,items] of result.decoded)decoded.set(k,[...(decoded.get(k)||[]),...items]);
      const shown=[...decoded.values()].reduce((n,items)=>n+items.length,0);
      if(shown){
        job.partial={decoded:new Map(decoded),count:shown,complete:false};
        for(const listener of job.listeners)listener(job.partial);
      }
    }
    let decoding=Promise.resolve();
    job.work=requestEvidence(api,key+'|job:'+(++monthJobId),value,month,endpoint,pages,isActive,
      batch=>{decoding=decoding.then(()=>isActive()?decodeMonth(batch,decodingBySource).then(deliver):undefined).catch(()=>{});})
      .then(result=>decodeMonth(result,decodingBySource)).then(result=>{
        if(!isActive())throw Error('PA scope changed');
        rememberMonth(key,result,month);return result;
      }).catch(async error=>{
        if(!isActive()||['ACCESS_DENIED','UNAUTHENTICATED','PA_WORK_PHOTOS_UNAVAILABLE','PA_WORK_PHOTO_RESTART','CONFIG_CHANGED'].includes(error?.code))throw error;
        await decoding;
        if(!isActive()||!decoded.size)throw error;
        return {decoded,count:[...decoded.values()].reduce((n,items)=>n+items.length,0),complete:false};
      }).finally(()=>{if(monthJobs.get(key)===job)monthJobs.delete(key);});
    return job.work;
  }
  function warmAdjacent(api,endpoint,value,pages,month,current,session){
    clearTimeout(warmTimer);
    if(monthJobs.size)return;
    const [y,m]=month.split('-').map(Number), today=window.PaEvidence.period(new Date(),0).month;
    const candidates=[1,-1].map(i=>new Date(Date.UTC(y,m-1+i,1)).toISOString().slice(0,7))
      .filter(s=>s<=today&&window.PaEvidence.periodFor(s));
    const next=candidates.find(s=>!readyMonth(cacheKey(endpoint,value,s,pages)));
    if(!next)return;
    warmTimer=setTimeout(()=>{
      if(!current()||monthSession!==session||monthJobs.size||document.hidden)return;
      const key=cacheKey(endpoint,value,next,pages);
      loadMonth(api,endpoint,value,pages,next,key,session).catch(()=>{});
    },450);
  }
  async function loadSelectedPhotoMedia(value,pages,selectedPeriod,turn,paperForm=null){
    if(!publicOrigin||location.hash!=='#pa-online'||!pages||selectedName!==value||epoch!==turn)return;
    const api=window.UnifiedApi;
    if(typeof api?.request!=='function'||typeof api.endpoint!=='function'){setTemplateOnly('ยังเปิดรูปไม่ได้ แบบเปล่ายังใช้งานได้');return;}
    const endpoint=api.endpoint(), month=selectedPeriod.month, key=cacheKey(endpoint,value,month,pages), session=monthSession;
    const current=()=>epoch===turn&&location.hash==='#pa-online'&&selectedName===value&&reportPeriod().month===month&&api.endpoint()===endpoint;
    const data={name:value,pages,_renderPeriod:selectedPeriod,paperForm};
    const blank=message=>setTemplateOnly(message);
    const photosOnlyReport=paperForm?.version===2;
    let prepared=photosOnlyReport?null:readyText(key,pages), lastMedia=null, finished=false, mediaFailed=false;
    function showMonth(result){
      lastMedia=result;
      if(!result.count){
        if(result.complete){
          if(prepared?.size){renderPages(pages,data,null,prepared);setAvailability(true,'รายงานพร้อมข้อความ ไม่มีรูปหลักฐาน');}
          else blank('เดือนที่เลือกยังไม่มีรายงานที่แนบรูป');
        }
        else setAvailability(false,'ยังโหลดรูปไม่ครบ กรุณาเลือกชื่อหรือเดือนอีกครั้งก่อนบันทึก PDF');
        return;
      }
      if(!result.decoded.size){setAvailability(false,'เปิดรูปในเดือนนี้ไม่ได้ กรุณาลองใหม่ก่อนบันทึก PDF');return;}
      paintEvidence(pages,data,result.decoded,result.complete,prepared);
      if(photosOnlyReport){
        const shown=mount.querySelectorAll('.pa-proof-item img').length;
        setAvailability(result.complete&&shown===result.count,shown===result.count&&result.complete?'แสดงรูปหลักฐาน '+shown+' รูป':'แสดงรูปหลักฐาน '+shown+' รูป · ยังโหลดไม่ครบ');
        return;
      }
      if(result.complete&&Number(mount.dataset.paUnmatchedPhotos)>0){setAvailability(true,'มีรูปที่ไม่ตรงหัวข้อในแบบรายงาน');return;}
      setAvailability(result.complete,result.complete?'พร้อมบันทึก PDF รวม '+result.count+' รูปจากรายงานในเดือนที่เลือก':'ยังโหลดรูปไม่ครบ กรุณาเลือกชื่อหรือเดือนอีกครั้งก่อนบันทึก PDF');
      if(download)download.disabled=true;
    }
    try{
      const cached=readyMonth(key);
      const stillCurrent=()=>current()&&monthSession===session&&!document.hidden;
      if(cached){
        showMonth(cached);
        if(cached.complete)warmAdjacent(api,endpoint,value,pages,month,current,session);
      }else setAvailability(false,'กำลังตรวจสิทธิ์บัญชีมหิดลและโหลดรูป…');
      function showPrepared(dataWork){
        if(!stillCurrent()||mediaFailed||!dataWork)return;
        prepared=dataWork;
        mount.dataset.preparedPaState=prepared.size?'text':'empty';
        if(prepared.size){
          if(lastMedia)showMonth(lastMedia);
          else{
            renderPages(pages,data,null,prepared);
            setAvailability(false,'แสดงรายละเอียดในรายงานแล้ว · กำลังโหลดรูปหลักฐาน');
          }
        }else if(!lastMedia&&!finished)setAvailability(false,'ยังไม่พบรายละเอียดที่เตรียมไว้ · กำลังตรวจรูปหลักฐาน');
      }
      if(prepared){if(!cached)showPrepared(prepared);}
      else if(!photosOnlyReport)void loadText(api,endpoint,value,pages,month,key,session).then(showPrepared).catch(()=>{});
      if(cached?.complete)return;
      const paintPartial=part=>{
        if(finished||!stillCurrent())return;
        showMonth(part);setAvailability(false,'แสดงรูปที่โหลดแล้ว · กำลังโหลดรูปที่เหลือ');
      };
      const result=await loadMonth(api,endpoint,value,pages,month,key,session,paintPartial);
      finished=true;
      if(!stillCurrent())return;
      showMonth(result);
      if(result.complete&&result.decoded.size>0)mount.dataset.preparedPaState='complete';
      if(result.complete&&monthSession===session&&!document.hidden)warmAdjacent(api,endpoint,value,pages,month,current,session);
    }catch(error){
      mediaFailed=true;
      if(!current()||document.hidden)return;
      if(['ACCESS_DENIED','UNAUTHENTICATED','PA_WORK_PHOTOS_UNAVAILABLE','CONFIG_CHANGED'].includes(error?.code)){
        clearMonths();renderPages(pages,data);
      }
      if(error?.code==='PA_WORK_PHOTOS_UNAVAILABLE'){blank('แบบเปล่า • ใช้บัญชีมหิดลเพื่อเปิดรูปหลักฐาน');return;}
      if(error?.code==='PA_WORK_NOT_FOUND'){blank('แบบเปล่า • ยังไม่พบข้อมูลรายงานที่ผูกกับชื่อนี้');return;}
      setAvailability(false,'ยังยืนยันรูปของเดือนนี้ไม่ได้ กรุณาเลือกชื่อหรือเดือนอีกครั้งก่อนบันทึก PDF');
    }
  }
  const bulkButton=document.getElementById('pa-layout-bulk');
  if(publicOrigin&&bulkButton){
    let running=false;
    bulkButton.addEventListener('click',async()=>{
      if(running||location.hash!=='#pa-online')return;
      const period=window.PaEvidence.periodFor(viewPeriod.value), output=document.getElementById('pa-layout-bulk-status');
      if(!period||!output||!window.PaBulk||!window.PaLayoutPdf)return;
      running=true;bulkButton.disabled=true;
      const api=window.UnifiedApi, endpoint=api?.endpoint?.(), profile=paProfileName();
      let stopped=false;
      const stop=()=>{stopped=true;};
      const current=()=>!stopped&&location.hash==='#pa-online'&&viewPeriod.value===period.month&&api?.endpoint?.()===endpoint&&paProfileName()===profile;
      const state=message=>{output.hidden=false;output.textContent=message;};
      window.addEventListener('hashchange',stop);
      window.addEventListener('pagehide',stop);
      window.addEventListener('mu:profile-changed',stop);
      viewPeriod.addEventListener('change',stop);
      clearTimeout(warmTimer);
      try{
        if(!endpoint)throw Error('PA bulk connection unavailable');
        state('กำลังตรวจสิทธิ์บัญชีมหิดลและเตรียมรายชื่อ…');
        // Do not start a bulk job using anonymous templates or a stale authorization.
        const authorized=decodePersonalCatalog(await api.request({action:'paPersonalBlankReportCatalog'},endpoint,20000));
        if(!authorized.size)throw Object.assign(Error('PA bulk viewer not verified'),{code:'PA_BULK_AUTH'});
        if(catalogFailed)catalogFailed=false;
        loadPublicCatalog();
        await catalogPending;
        if(!current())return;
        if(!publicCatalog)throw Error('PA bulk catalog unavailable');
        const scope=new Map(publicCatalog);
        for(const [person,template] of authorized)scope.set(person,template.pages);
        const people=[...scope.keys()].sort((a,b)=>a.localeCompare(b,'th'));
        const pdf=await window.PaLayoutPdf.prepare();
        const zip=window.PaBulk.archive(), summary=[], problems=[];
        let success=0;
        for(const [i,person] of people.entries()){
          if(!current())return;
          state('กำลังทำ PDF '+(i+1)+'/'+people.length+' · '+person);
          const pages=scope.get(person), template=authorized.get(person), target=node('div');
          try{
            let media={photos:new Map(),count:0,complete:true}, work=null, notLinked=false;
            if(template?.reporting!==false){
              const fetchText=template?.paperForm?.version===2?Promise.resolve(null):api.request({action:'paWorkReportPhotoMedia',selectedName:person,month:period.month,
                photoPageVersion:2,includeWorkDetails:true,preparedTextOnly:true},endpoint,20000).then(raw=>window.PaEvidence.preparedWork(raw,{month:period.month,displayName:person,pages})).catch(()=>null);
              try{media=await requestEvidence(api,'bulk:'+i+':'+period.month,person,period.month,endpoint,pages,current);}
              catch(error){
                if(error?.code!=='PA_WORK_NOT_FOUND'||template?.reporting===true)throw error;
                notLinked=true;
              }
              work=await fetchText;
              if(!current())return;
              if(!media.complete)throw Error('PA bulk images incomplete');
            }else notLinked=true;
            renderPages(pages,{name:person,pages,_renderPeriod:period,paperForm:template?.paperForm},media.photos,work,target);
            if(Number(target.dataset.paUnmatchedPhotos)>0)throw Error('PA bulk images not mapped');
            if(!media.count&&!work?.size){
              const cover=target.querySelector('.pa-paper-name');
              if(!cover?.closest('.pa-structured-first-page'))cover?.after(node('p',{class:'pa-paper-template-notice'},notLinked?'แบบรายงานเปล่า · ยังไม่มีข้อมูลที่ผูกกับชื่อนี้':'แบบรายงานเปล่า · ไม่มีข้อมูลเดือนที่เลือก'));
            }
            const bytes=await pdf.make(target);
            if(!current())return;
            zip.add(window.PaBulk.pdfName(person,period.label),bytes);
            success++;
            summary.push(person+' : '+(media.count||work?.size?'รายงาน'+(media.count?' ('+media.count+' รูป)':''):'แบบรายงานเปล่า'));
          }catch(error){
            if(!current())return;
            if(['ACCESS_DENIED','UNAUTHENTICATED','PA_WORK_PHOTOS_UNAVAILABLE','CONFIG_CHANGED','PA_BULK_LIMIT'].includes(error?.code))throw error;
            problems.push(person+' : เปิดข้อมูลหรือจัดทำ PDF ไม่ครบ กรุณาเปิดรายงานรายคน');
          }finally{target.replaceChildren();}
        }
        if(!current())return;
        if(!success){state('ยังไม่สามารถสร้าง PDF ได้เลยในเดือนนี้ กรุณาลองใหม่');return;}
        if(problems.length)zip.add('รายการที่ไม่ได้รวมใน ZIP.txt',new TextEncoder().encode('\uFEFF'+problems.join('\r\n')));
        zip.add('รายการไฟล์ PA.txt',new TextEncoder().encode('\uFEFF'+period.label+'\r\n'+summary.join('\r\n')));
        if(!current())return;
        window.PaBulk.download(zip.finish(),window.PaBulk.zipName(period.label));
        state('ดาวน์โหลดแล้ว '+success+'/'+people.length+' ไฟล์'+(problems.length?' · เปิดรายการที่ไม่ได้รวมใน ZIP เพื่อตรวจสอบ':''));
      }catch(error){
        if(current()) state(error?.code==='PA_BULK_LIMIT'?'ชุดรายงานใหญ่เกินขนาดที่อุปกรณ์รองรับ กรุณาดาวน์โหลดรายคน':
          ['ACCESS_DENIED','UNAUTHENTICATED','PA_WORK_PHOTOS_UNAVAILABLE','PA_BULK_AUTH'].includes(error?.code)?'กรุณาลงชื่อด้วยบัญชีมหิดลก่อนดาวน์โหลดทั้งหมด':'ดาวน์โหลด PA ทั้งหมดไม่สำเร็จ กรุณาลองใหม่');
      }finally{
        window.removeEventListener('hashchange',stop);
        window.removeEventListener('pagehide',stop);
        window.removeEventListener('mu:profile-changed',stop);
        viewPeriod.removeEventListener('change',stop);
        if(!current())state('ยกเลิกการดาวน์โหลดชุดเดิมแล้ว');
        running=false;bulkButton.disabled=false;
      }
    });
  }else if(bulkButton){bulkButton.hidden=true;}
  let defaultOwnerGeneration=0,ownerManuallyPicked=false,lastPaProfile='';
  const paProfileName=()=>{
    const value=window.HubSelectedProfile?.get?.()?.name;
    return safeName(value)&&!/[<>]/u.test(value)?normal(value):'';
  };
  async function openProfileReport(){
    if(!publicOrigin||location.hash!=='#pa-online'||ownerManuallyPicked||selectedName)return;
    const value=paProfileName();
    if(!value)return;
    const turn=++defaultOwnerGeneration;
    loadPublicCatalog();loadPersonalReports();
    await Promise.all([catalogPending,personalPending]);
    if(turn!==defaultOwnerGeneration||location.hash!=='#pa-online'||ownerManuallyPicked||selectedName||paProfileName()!==value)return;
    if(!personalReports?.has(value)&&!publicCatalog?.has(value))return;
    name.value=value;
    hide();
    void selectTemplate(value);
  }
  if(publicOrigin){
    addEventListener('mu:profile-changed',()=>{
      const profile=paProfileName();
      if(profile===lastPaProfile){void openProfileReport();return;}
      lastPaProfile=profile;
      clearMonths();evidenceRequests.clear();defaultOwnerGeneration++;ownerManuallyPicked=false;
      if(location.hash!=='#pa-online')return;
      clearPrint();invalidate();name.value='';hide();
      void openProfileReport();
    });
    addEventListener('pagehide',()=>{clearMonths();evidenceRequests.clear();if(selectedName)invalidate();});
    addEventListener('mu:data-changed',clearMonths);
    function makeVisibilityResume({ readPendingKey, purge, isSameSelection, resume }) {
      let wasHidden = false;
      let pending = null;
    
      const toScope = (raw) => {
        if (!raw || typeof raw !== "object") return null;
        if (typeof raw.owner !== "string" || !raw.owner) return null;
        if (typeof raw.period !== "string" || !raw.period) return null;
        if (typeof raw.epoch !== "number" || !Number.isFinite(raw.epoch)) return null;
        if (typeof raw.profile !== "string" || !raw.profile) return null;
        if (typeof raw.endpoint !== "string" || !raw.endpoint) return null;
        return {
          owner: raw.owner,
          period: raw.period,
          epoch: raw.epoch,
          profile: raw.profile,
          endpoint: raw.endpoint,
        };
      };
    
      return (hidden) => {
        const isHidden = Boolean(hidden);
        if (isHidden) {
          if (!wasHidden) {
            wasHidden = true;
            purge();
            pending = toScope(readPendingKey());
          }
          return;
        }
    
        if (!wasHidden) return;
        wasHidden = false;
    
        const captured = pending;
        pending = null;
        if (!captured) return;
    
        if (isSameSelection(captured)) {
          resume(captured);
        }
      };
    }
    const onPaVisibility = makeVisibilityResume({
      readPendingKey: () => location.hash === '#pa-online' && selectedName && mount.dataset.templateAvailable !== 'true'
        ? { owner: selectedName, period: reportPeriod().month, epoch, profile: paProfileName(), endpoint: window.UnifiedApi?.endpoint?.() }
        : null,
      purge: clearMonths,
      isSameSelection: s => location.hash === '#pa-online' && selectedName === s.owner && reportPeriod().month === s.period &&
        epoch === s.epoch && paProfileName() === s.profile && window.UnifiedApi?.endpoint?.() === s.endpoint && mount.dataset.templateAvailable !== 'true',
      resume: s => { void selectTemplate(s.owner); }
    });
    document.addEventListener('visibilitychange', () => onPaVisibility(document.hidden));
  }

  async function renderDrivePhotos(evidence,data,value,turn){
    const month=data._renderPeriod.month, endpoint=window.UnifiedApi.endpoint();
    const jobs=[...evidence].flatMap(([topic,list])=>list.filter(report=>report.hasPhoto!==false).map(report=>({topic,report})));
    if(!jobs.length){setAvailability(true,'รายงานพร้อมข้อความ ไม่มีรูปหลักฐาน');return;}
    const refs=new Map();
    let missing=0, cursor=0, stopped=false, timer;
    const current=()=>epoch===turn&&location.hash==='#pa-online';
    async function receive(){
      while(!stopped&&current()&&cursor<jobs.length){
        const {topic,report}=jobs[cursor++];
        try{
          const response=await window.UnifiedApi.request({action:'paWorkReportPhotoLinks',selectedName:value,month,reportId:report.reportId,assignmentKey:report.assignmentKey},endpoint);
          if(!current()||stopped)return;
          const photos=window.PaEvidence.previewLinks(response,report,month);
          if(photos.length)refs.set(report.reportId,photos);else missing++;
        }catch(_){if(current()&&!stopped)missing++;}
      }
    }
    const deadline=new Promise(resolve=>{timer=setTimeout(()=>{stopped=true;resolve();},12000);});
    await Promise.race([Promise.all(Array.from({length:Math.min(3,jobs.length)},receive)),deadline]);
    clearTimeout(timer);
    if(!current())return;
    if(refs.size){
      const snapshot=mount.cloneNode(true), enriched=new Map();
      for(const [topic,list] of evidence)enriched.set(topic,list.flatMap(report=>[report,...(refs.get(report.reportId)||[])]));
      renderPages(data.pages,data,enriched);setDocumentName(value);
      const first=snapshot.querySelector('.pa-paper-name');
      if(first&&!first.closest('.pa-nir-first-page,.pa-structured-first-page'))first.after(node('div',{class:'pa-paper-template-notice'},'PDF นี้ไม่รวมรูปจาก Drive'));
      mount.paPdfSnapshot=snapshot;
      download.textContent='ดาวน์โหลด PDF (ไม่รวมรูป)';
    }
    setAvailability(true,missing||stopped?'บางรูปยังเปิดไม่ได้ ใช้ปุ่มพิมพ์เพื่อบันทึกหน้าที่เปิดรูปได้':'ตรวจว่ารูปปรากฏในตัวอย่างก่อนบันทึกเป็น PDF');
  }
  function hide(){options.replaceChildren();options.hidden=true;name.setAttribute('aria-expanded','false');}
  function fillName(){const value=normal(name.value);if(identity)identity.textContent='ชื่อผู้รับการประเมิน: '+(value||'____________________');}
  const paNameText=value=>normal(value).normalize('NFC').toLocaleLowerCase('th');
  function show(){
    hide();
    const query=paNameText(name.value);
    const directory=window.HubStaffDirectory;
    if(!query)return;
    const profile=window.HubSelectedProfile?.get?.()?.name;
    const entries=new Map();
    if(publicOrigin){
      // The homepage already publishes these display names. Reuse them for search;
      // the existing template and PDF authorization rules are intentionally unchanged.
      for(const value of window.HubPublicHomepageNames||[])if(safeName(value)&&!/[<>]/u.test(value))entries.set(normal(value),'directory');
      for(const value of publicCatalog?.keys()||[])entries.set(normal(value),'public');
      for(const value of personalReports?.keys()||[])entries.set(normal(value),'personal');
    }
    else if(safeName(profile))entries.set(normal(profile),'profile');
    if(!publicOrigin&&Array.isArray(directory))for(const p of directory)if(safeName(p?.name))entries.set(normal(p.name),'directory');
    for(const value of localNames)entries.set(value,'local');
    const tokens=query.split(/\s+/u);
    const names=[...entries.keys()].filter(n=>tokens.every(token=>paNameText(n).includes(token)));
    for(const value of names){
      const button=node('button',{type:'button'},value+(entries.get(value)==='profile'?' (ชื่อที่ใช้ในแอป)':''));
      button.addEventListener('click',()=>{ownerManuallyPicked=true;name.value=value;hide();name.focus();selectTemplate(value);});
      button.addEventListener('keydown',event=>{
        if(event.key==='ArrowDown'){event.preventDefault();(button.nextElementSibling||button).focus();}
        else if(event.key==='ArrowUp'){event.preventDefault();(button.previousElementSibling||name).focus();}
        else if(event.key==='Escape'){event.preventDefault();hide();name.focus();}
      });
      options.append(button);
    }
    if(publicOrigin&&!names.length&&!publicCatalog&&status){status.hidden=false;status.textContent=catalogFailed?'ยังไม่มีรายการต้นแบบ PA สาธารณะให้ค้นหา':'กำลังตรวจรายการต้นแบบ PA สาธารณะ';}
    if(publicOrigin&&publicCatalog&&!names.length&&!selectedName)setAvailability(false,personalPending?'กำลังค้นหารายชื่อ…':'ไม่พบชื่อที่ตรงกับคำค้น');
    if(names.length){options.hidden=false;name.setAttribute('aria-expanded','true');}
  }
  function localRoster(){
    if(!privateOrigin||location.hash!=='#pa-online'||pending||Date.now()-lastFailure<1500)return;
    const ctl=new AbortController();
    const timer=setTimeout(()=>ctl.abort(),3500);
    pending=fetch('http://127.0.0.1:17843/pa-roster',{method:'GET',headers:{'X-Waste-PA-Local':'names-v1'},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal})
      .then(r=>{if(!r.ok)throw Error('Local roster unavailable');return r.json();})
      .then(data=>{
        if(data?.version!==1||!Array.isArray(data.names)||data.names.length!==43||!data.names.every(safeName))throw Error('Invalid local roster');
        localNames=[...new Set(data.names.map(normal))];lastFailure=0;
        if(location.hash==='#pa-online')show();
      }).catch(()=>{lastFailure=Date.now();}).finally(()=>{clearTimeout(timer);pending=null;});
  }
  viewPeriod.addEventListener('change',()=>{
    if(location.hash!=='#pa-online')return;
    if(!window.PaEvidence.periodFor(viewPeriod.value))viewPeriod.value=mount.dataset.documentMonth||window.PaEvidence.period(new Date(),0).month;
    if(selectedName)selectTemplate(selectedName);else{invalidate();if(!publicOrigin)renderPages(blank);fillName();}
  });
  name.addEventListener('input',()=>{ownerManuallyPicked=true;invalidate();fillName();show();if(!localNames.length)localRoster();loadPublicCatalog();loadPersonalReports();});
  name.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'){show();if(options.firstElementChild){event.preventDefault();options.firstElementChild.focus();}}
    else if(event.key==='Escape')hide();
  });
  document.getElementById('pa-layout').addEventListener('focusout',event=>{
    if(event.target!==name&&!options.contains(event.target))return;
    if(event.relatedTarget!==name&&!options.contains(event.relatedTarget))hide();
  });
  addEventListener('hashchange',()=>{
    if(location.hash==='#pa-online'){localRoster();loadPublicCatalog();loadPersonalReports();if(selectedName)selectTemplate(selectedName);else void openProfileReport();return;}
    defaultOwnerGeneration++;ownerManuallyPicked=false;
    defaultPeriod();if(!publicOrigin)renderPages(blank);
    clearPrint();invalidate();name.value='';if(!privateOrigin)localNames=[];fillName();hide();
  });
  lastPaProfile=paProfileName();
  localRoster();loadPublicCatalog();loadPersonalReports();void openProfileReport();
})();
