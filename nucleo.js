// =====================================================================================
// nucleo.js — lógica compartilhada pelo modo clássico (index.html) e pelo modo novo (novo/)
// Leitura do prontuário, tabelas SESA-PR/PCDT, regras de TER, cálculos e geração do PDF.
// Depende de: pdf-lib (PDFLib), meds.js, cids.js (PCDT), sesa.js (SESA), ter/ters.js (TERS).
// Para páginas em subpasta, defina window.LME_BASE='../' antes de carregar este arquivo.
// =====================================================================================
// valor de um campo no objeto de dados (string, sem espaços nas pontas)
function vD(D,k){const v=D&&D[k];return v==null?'':String(v).trim();}

// ---- unidades e médicos cadastrados ----
const UNIDADES=[{nome:'USF Jardim Zeballos',cod:'7826117',cidade:'Guaíra - PR'},{nome:'USF Vila Alta',cod:'2783576',cidade:'Guaíra - PR'}];
const MEDICOS=[{nome:'ALNO POIARES VIEIRA',cod:'704107127001673',crm:'49410',uf:'PR'},{nome:'PATRICIA RODRIGUES MELO',cod:'700505194792654',crm:'49411',uf:'PR'}];
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
function acharPreset(list,txt){const t=norm(txt);return list.find(p=>t.includes(norm(p.nome))||norm(p.nome).includes(t));}

function titulo(s){return s.toLowerCase().replace(/(^|\s)(\S)/g,(m,a,b)=>a+b.toUpperCase()).replace(/\s(Da|De|Do|Das|Dos|E)\s/g,m=>m.toLowerCase());}

// ---- leitura do prontuário colado ----
function parseCadastro(t){
  const L=t.split(/\r?\n/).map(s=>s.trim());const get=re=>{for(let i=0;i<L.length;i++){const m=L[i].match(re);if(m){const rest=L[i].slice(m[0].length).trim();if(rest)return rest;for(let j=i+1;j<L.length;j++)if(L[j])return /:$/.test(L[j])?'':L[j];}}return '';};
  const d={};
  d.nome=get(/^Usu[aá]rio\s*Servi[cç]o\s*:/i).replace(/^[\d.\-\/]+\s+/,'');
  const fil=get(/^Filia[cç][aã]o\s*:/i);d.mae=fil.split('/')[0].trim();
  d.tel=get(/^Telefone\s*:/i);
  d.cns=get(/^Cart[aã]o\s*SUS[^:]*:/i).replace(/\D/g,'');
  d.cpf=get(/^CPF\s*:/i).replace(/\D/g,'');
  d.raca=get(/^Ra[cç]a\s*\/?\s*Cor\s*:/i).toUpperCase();
  d.sexo=get(/^Sexo\s*:/i).toUpperCase();
  const dn=get(/^Data de nascimento[^:]*:/i);d.idade=(dn.match(/(\d+)\s*ano/)||[])[1]||'';d.nasc=(dn.match(/\d{2}\/\d{2}\/\d{4}/)||[])[0]||'';
  d.alergia=get(/^Alergias\s*:?$/i);
  // doenças crônicas (PPDC)
  const dc=new Set();if(/PPDC DM|diab[eé]tic/i.test(t))dc.add('DM');if(/PPDC HA|hipertens/i.test(t))dc.add('HAS');
  d.negaAlergMed=/Medicamentos\s*:\s*NEGA/i.test(t);d.outros=get(/^Outros\s*:/i);d.dc=[...dc];
  // primeira consulta da tabela (mais recente)
  // leitura independente de tabulações/quebras de linha: pega o trecho da consulta mais recente
  const mAt=t.match(/\bAt\s+(\d{2}\/\d{2}\/\d{4})/)||t.match(/\bAg\s+(\d{2}\/\d{2}\/\d{4})/);
  if(mAt){
    d.data=mAt[1];
    let seg=t.slice(mAt.index+mAt[0].length);
    const fim=seg.search(/OBSERVA[CÇ][AÃ]O|\bA[tg]\s+\d{2}\/\d{2}\/\d{4}/i);if(fim>0)seg=seg.slice(0,fim);
    const pre=seg.split(/Insc\s*:/i);const cab=pre[0];
    const crm=(pre[1]||'').match(/^\s*CRM-?([A-Z]{2})\s*(\d+)/i);if(crm){d.crmUf=crm[1].toUpperCase();d.crm=crm[2];}
    // unidade e profissional: colunas por tabulação/linha, senão pelas listas conhecidas
    const cel=cab.replace(/^\s*\d{2}:\d{2}(:\d{2})?/,'').split(/\t|\n/).map(s=>s.trim()).filter(Boolean);
    // primeiro tenta as unidades/médicos cadastrados (resiste a quebras de linha no nome)
    const u=UNIDADES.find(p=>norm(cab).includes(norm(p.nome))),mm=MEDICOS.find(p=>norm(cab).includes(norm(p.nome)));
    if(u)d.unidade=u.nome;else if(cel.length>=3)d.unidade=cel[0];
    if(mm)d.medico=mm.nome;else if(cel.length>=3)d.medico=cel[cel.length-1];
    // só aceita o profissional como médico se o registro for CRM ou o CBO for de médico (a última consulta pode ser de enfermagem)
    const cons=((pre[1]||'').match(/^\s*([A-Z]{2,6})\s*-?\s*[A-Z]{2}\s*\d+/i)||[])[1]||'';d.conselho=cons.toUpperCase();
    const ehMedico=d.conselho==='CRM'||(!d.conselho&&/M[EÉ]DIC[OA]/i.test(cab));
    if(!ehMedico&&d.medico){d.profissional=d.medico;d.medico='';}
    // sinais vitais: depois do CRM
    const vit=(pre[1]||cab).replace(/^\s*[A-Z]{2,6}-[A-Z]{2}\s*\d+/i,'');
    let m=vit.match(/(\d{1,3},\d{1,3})\s+([0-2],\d{2})(?!\d)/);
    if(m){d.peso=m[1];d.alt=m[2];}else{m=vit.match(/(\d{1,3},\d{3})/);if(m)d.peso=m[1];}
    const pa=vit.match(/\b(\d{2,3}\/\d{2,3})\b/);
    if(pa){d.pa=pa[1];const r=vit.slice(pa.index+pa[0].length);d.imc=(r.match(/^\s*(\d{2},\d{2})/)||[])[1];
      const g=r.match(/(\d{2,3},\d{2}|-)\s*\/\s*(\d{2,3},\d{2}|-)/);if(g){d.glic=g[1]!=='-'?g[1]:g[2];d.glicTipo=g[1]!=='-'?'em jejum':'pós-prandial';}}
  }
  // altura anotada no cadastro (ex.: "alt=1,58", "ALT- 156") se não veio da consulta
  if(!d.alt){const a=t.match(/\balt\.?\s*[=:\-]?\s*(\d,\d{2}|1\d{2})\b/i);if(a)d.alt=a[1];}
  return d;
}

// ---- CIDs filtrados pelos medicamentos escolhidos ----
// Procura o medicamento na tabela da SESA-PR (sesa.js); sem correspondência, usa cids.js.
// "núcleo" do nome: sem acento/espaços, sem prefixo de programa, até a última dose (ex.: FORMOTEROL6MCG+BUDESONIDA200MCG)
function nucleo(n){const c=String(n).split('(')[0].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/^PRSDOR\s+/,'').replace(/\s+/g,'');const m=c.match(/^.*\d(MG\/ML|MCG|MG|ML|UI|G)/);return m?m[0]:c;}
function sesaDoMed(nome){
  const S=window.SESA;if(!S||!S.meds)return null;
  const k=nucleo(nome);let hits=S.meds.filter(e=>nucleo(e.nome)===k);
  if(!hits.length){const g=norm(nome).replace(/^PRSDOR\s+/,'').split(/[\s\d(+]/)[0];if(g.length>=4)hits=S.meds.filter(e=>norm(e.nome).replace(/^PRSDOR\s+/,'').split(/[\s\d(+]/)[0]===g);}
  return hits.length?hits:null;
}
// Diagnóstico por extenso: usa o nome completo de cids.js quando existe; senão expande abreviações do DATASUS.
const DIAG_FULL=new Map();(window.PCDT||[]).forEach(g=>g.cids.forEach(([c,d])=>DIAG_FULL.set(c,d)));
const ABREV=[[/\bC\//g,'COM '],[/\bS\//g,'SEM '],[/\bOUTR\b/g,'OUTRAS'],[/\bNE\b/g,'NÃO ESPECIFICADA'],[/\bDOENC\b/g,'DOENÇA'],[/\bDOEN\b/g,'DOENÇA'],
  [/\bINSUF\b/g,'INSUFICIÊNCIA'],[/\bCOMPLIC\b/g,'COMPLICAÇÕES'],[/\bCOMPL\b/g,'COMPLICAÇÕES'],[/\bESPEC\b/g,'ESPECIFICADAS'],[/\bSINDR\b/g,'SÍNDROME'],
  [/\bMULT\b/g,'MÚLTIPLAS'],[/\bDEFIC\b/g,'DEFICIÊNCIAS'],[/\bCEREBR\b/g,'CEREBRAL'],[/\bPRIM\b/g,'PRIMÁRIA'],[/\bFORM\b/g,'FORMAS'],[/\bEPILEP\b/g,'EPILEPSIA']];
function diagExtenso(c,d){if(DIAG_FULL.has(c))return DIAG_FULL.get(c);let t=' '+String(d||'')+' ';ABREV.forEach(([r,v])=>t=t.replace(r,v));return t.replace(/\s+/g,' ').trim();}

// Medicamentos -> CIDs aceitos, protocolos, documentos (por protocolo). nomes: lista de nomes; cidAt: CID atual.
function protocolosDe(nomes,cidAt){
  cidAt=String(cidAt||'').trim().toUpperCase();
  const out=new Map(),protos=new Set(),semTabela=[],docs=[];
  for(const nome0 of nomes){const nome=String(nome0||'').trim();if(!nome)continue;
    const hs=sesaDoMed(nome);
    if(hs){const porP=new Map();hs.forEach(h=>{protos.add(h.pcdt);h.cids.forEach(([c,dg])=>out.set(c,diagExtenso(c,dg)));const e=porP.get(h.pcdt)||{docs:h.docs,cids:new Set()};h.cids.forEach(([c])=>e.cids.add(c));porP.set(h.pcdt,e);});
      // com CID escolhido, mostra só o(s) protocolo(s) que aceitam esse CID
      let ps=[...porP];const f=ps.filter(([,e])=>e.cids.has(cidAt));if(f.length)ps=f;
      ps.forEach(([pc,e])=>docs.push({med:nome+(porP.size>1?' — '+pc:''),docs:e.docs,fonte:'SESA-PR'}));continue;}
    const m=norm(nome).toLowerCase();const g=(window.PCDT||[]).find(p=>p.meds.some(k=>m.startsWith(k)));
    if(!g){semTabela.push(nome);continue;}
    protos.add(g.protocolo);g.cids.forEach(([c,dg])=>out.set(c,dg));}
  return {cids:out,protos:[...protos],semTabela,docs};
}
// ---- TER ----
const semAc=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function terDoProtocolo(pc){const n=semAc(pc);return Object.keys(window.TERS||{}).find(k=>TERS[k].protocolos.some(x=>n.includes(x)));}

const PCID_DESC={'R52.1':'DOR CRÔNICA INTRATÁVEL','R52.2':'OUTRA DOR CRÔNICA'};

// Medicamentos mais usados (chips nos dois modos): [rótulo, nome na lista oficial]
const MEDS_FAVORITOS=[['Atorvastatina 40','Atorvastatina 40 mg (comprimido)'],['Clopidogrel 75','Clopidogrel 75 mg (comprimido)'],
  ['Alenia 12/400','Formoterol 12 mcg + Budesonida 400 mcg (cápsula inalante)'],['Dapagliflozina 10','Dapagliflozina 10 mg (comprimido)'],
  ['Codeína 30','Codeína 30 mg (comprimido)'],['Ciprofibrato 100','Ciprofibrato 100 mg (comprimido)'],['Fenofibrato 200','Fenofibrato 200 mg (cápsula)'],
  ['Donepezila 10','Donepezila 10 mg (comprimido)'],['Memantina 10','Memantina 10 mg (comprimido revestido)'],['Oxibutinina 5','Oxibutinina 5mg (comprimido)'],
  ['Gabapentina 300','Gabapentina 300 mg (cápsula)'],['Atorvastatina 20','Atorvastatina 20 mg (comprimido)'],
  ['Alenia 6/200','Formoterol 6mcg + Budesonida 200 mcg (cápsula inalante)'],['Mesalazina 500','Mesalazina 500 mg (comprimido)']];
// Frases rápidas da anamnese (os dois modos): m = forma masculina, f = feminina (sem f: igual)
const FRASES_PADRAO=[
  {m:'diabético',f:'diabética'},{m:'hipertenso',f:'hipertensa'},{m:'alto risco cardiovascular'},{m:'dislipidêmico',f:'dislipidêmica'},
  {m:'obeso',f:'obesa'},{m:'tabagista'},{m:'ex-tabagista'},{m:'doença renal crônica'},{m:'IAM prévio'},{m:'AVC prévio'},
  {m:'doença arterial coronariana'},{m:'sem controle com sinvastatina 40 mg'},{m:'intolerância a sinvastatina'},{m:'em uso regular das medicações'}];
// Lista de busca: lista oficial (meds.js) + medicamentos que só existem na SESA-PR (programas estaduais). Monta uma vez só.
function listaMedicamentos(){const M=window.MEDS=window.MEDS||[];if(M._completa)return M;const S=window.SESA;const tem=new Set(M.map(m=>nucleo(m)));
  const t=s=>s.toLowerCase().replace(/(^|[\s+])([a-zà-ú])/g,(m,a,b)=>a+b.toUpperCase());
  if(S&&S.meds)S.meds.forEach(e=>{const n=String(e.nome).replace(/^PRSDOR\s+/i,'').trim();if(tem.has(nucleo(n)))return;tem.add(nucleo(n));M.push(t(n)+' ('+String(e.apres).toLowerCase()+')');});
  M.sort((a,b)=>a.localeCompare(b,'pt'));M._completa=true;return M;}
const PRSDOR_MEDS=['codeina','morfina','metadona','gabapentina'];
const ehPrsdor=nome=>{const n=semAc(nome).replace(/^prsdor\s+/,'');return PRSDOR_MEDS.some(k=>n.startsWith(k));};

// TERs que se aplicam (modelo 'prsdor': só o do programa; CEAF: pelos protocolos, filtrando pelo CID)
function tersDe(nomes,cidAt,modelo){
  if(modelo==='fralda')return [];
  nomes=nomes.map(n=>String(n||'').trim()).filter(Boolean);cidAt=String(cidAt||'').trim().toUpperCase();
  if(modelo==='prsdor')return nomes.some(ehPrsdor)?['prsdor']:[];
  const out=[];
  for(const nome of nomes){let prots=[];const hs=sesaDoMed(nome);
    if(hs){let h2=hs.filter(h=>h.cids.some(([c])=>c===cidAt));if(!h2.length)h2=hs;prots=h2.map(h=>h.pcdt);}
    else{const m=semAc(nome);const g=(window.PCDT||[]).find(p=>p.meds.some(k=>m.startsWith(k)));if(g)prots=[g.protocolo];}
    prots.forEach(pc=>{const k=terDoProtocolo(pc);if(k&&k!=='prsdor'&&!out.includes(k))out.push(k);});}
  return out;
}
// ---- checklist de documentos (SESA-PR) ----
const NOME_TIPO={nova:'Solicitação inicial',adequacao:'Adequação de solicitação',renovacao:'Renovação de solicitação'};
function avisoDPOC(nomes,cidAt,tipo){
  const temFB=nomes.some(n=>{const x=semAc(n);return x.includes('formoterol')&&x.includes('budesonida');});
  if(!(temFB&&/^J44/.test(String(cidAt||'').trim().toUpperCase())))return '';
  return tipo==='nova'?'⚠ DPOC: desde a Portaria Conjunta MS nº 29/2025, a SESA-PR NÃO aceita novas solicitações de formoterol + budesonida para DPOC. Só é mantido para quem já usa e está bem controlado (renovação/adequação).'
    :'ℹ DPOC: formoterol + budesonida só é mantido para pacientes que já usam e estão com bom controle clínico (Portaria Conjunta MS nº 29/2025).';
}
// secoes: [{titulo, itens:[texto], links:[url|'']}]
function checklistDe(nomes,cidAt,tipo){
  tipo=tipo||'nova';const S=window.SESA;const {docs}=protocolosDe(nomes,cidAt);const secoes=[];
  if(docs.length){
    if(S&&S.gerais)secoes.push({titulo:'Documentos gerais',itens:S.gerais.slice(),links:S.gerais.map(g=>(S.linksGerais||{})[g]||'')});
    const vistos=new Set();
    docs.forEach(d=>{const l=d.docs.filter(x=>x[tipo]).map(x=>({t:x.d+(x.val?` (validade ${x.val} meses)`:''),link:x.link||''})).filter(o=>!vistos.has(o.t));l.forEach(o=>vistos.add(o.t));
      secoes.push(l.length?{titulo:d.med,itens:l.map(o=>o.t),links:l.map(o=>o.link)}:{titulo:d.med,itens:['Nada específico além dos documentos gerais.'],links:['']});});
  }
  return {secoes,aviso:docs.length?avisoDPOC(nomes,cidAt,tipo):'',nomeTipo:NOME_TIPO[tipo]};
}
// ---- cálculos ----
const numBR=v=>parseFloat(String(v||'').replace(',','.'));
// CKD-EPI 2021 (sem raça): TFG = 142 × min(Cr/κ,1)^α × max(Cr/κ,1)^-1,200 × 0,9938^idade × 1,012 [mulher]
function tfgCKDEPI(cr,idade,sexo){if(!(cr>0)||!(idade>0)||!sexo)return null;const f=sexo==='F',k=f?0.7:0.9,a=f?-0.241:-0.302;
  return 142*Math.pow(Math.min(cr/k,1),a)*Math.pow(Math.max(cr/k,1),-1.2)*Math.pow(0.9938,idade)*(f?1.012:1);}
// LDL pela fórmula de Friedewald (CT − HDL − TRIG/5), só com TRIG < 400
function friedewald(ct,hdl,tg){return (ct>0&&hdl>0&&tg>0&&tg<400)?Math.round(ct-hdl-tg/5):null;}
// CID sempre maiúsculo e com ponto: m199 -> M19.9
function fmtCID(v){v=String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return /^[A-Z]\d{2}[0-9A-Z]/.test(v)?v.slice(0,3)+'.'+v.slice(3,4):v.slice(0,4);}

// ---- anamnese (campo 11): quadro de 520 x 46 pt; a letra diminui até 5 pt ----
const ANAM={w:520,h:46,min:5};let _fonteMedida=null;
function fonteMedida(){if(!_fonteMedida&&window.PDFLib)_fonteMedida=PDFLib.StandardFontEmbedder.for(PDFLib.StandardFonts.Helvetica);return _fonteMedida;}
// devolve {s: tamanho da letra, cabe: true/false}; sem pdf-lib carregado, estima pelo número de caracteres
function medidaAnamnese(texto,font){font=font||fonteMedida();const an=String(texto||'');if(!an.trim())return {s:9,cabe:true};
  if(!font)return {s:9,cabe:an.length<=1400};const t=safe(font,an);
  for(let s=9;s>=ANAM.min;s-=.25){if(wrap(font,t,s,ANAM.w).length*s*1.15<=ANAM.h)return {s,cabe:true};}return {s:ANAM.min,cabe:false};}
// texto para o contador da anamnese (os dois modos)
function avisoAnamnese(texto,modelo){const n=String(texto||'').length;if(!n)return {t:'',over:false};const m=modelo==='fralda'?medidaFralda(texto):medidaAnamnese(texto);
  return {t:n+' caracteres · '+(!m.cabe?(modelo==='fralda'?'NÃO CABE nas linhas da justificativa':'NÃO CABE no campo 11')+' — encurte o texto (o final sairia cortado)':m.s>=8?'cabe bem no campo ✓':'cabe, com letra reduzida ('+String(m.s).replace('.',',')+' pt)'),over:!m.cabe};}

// ---------- geração do PDF ----------
// coordenadas (pontos PDF, origem inferior esquerda) obtidas dos campos do formulário oficial
const COLS=[370,400,434,467,498,529], COLW=[29,34,32,30,30,32];
const ROWY=[544,525,506,489,470,451];
const RADIO={
  trat:{0:[46,324],1:[88,324]}, incapaz:{0:[46,266],1:[84,266]},
  por:{0:[229,163],1:[277,163],2:[354,163],3:[484,164],4:[45,149]},
  raca:{0:[45,118],1:[98,116],2:[45,106],3:[98,103],4:[45,91]},
  doctipo:{0:[45,65],1:[88,65]}
};
const BASES={};
async function base(arq='lme-2026.pdf'){ if(!BASES[arq]){const r=await fetch((window.LME_BASE||'')+arq);if(!r.ok)throw new Error('Não foi possível carregar o formulário em branco');BASES[arq]=await r.arrayBuffer();} return BASES[arq]; }

function fit(font,t,size,w,min=6){while(size>min&&font.widthOfTextAtSize(t,size)>w)size-=.25;return size;}
// Troca caracteres que a fonte do PDF não suporta. Quebras de linha são preservadas;
// tabulação vira espaço; aspas/travessões "tipográficos" viram equivalentes simples.
function safe(font,t){
  t=String(t||'').replace(/\r\n?/g,'\n').replace(/\t/g,' ').replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,'-').replace(/\u00A0/g,' ');
  return [...t].map(c=>{if(c==='\n')return c;try{font.encodeText(c);return c;}catch(e){return '?';}}).join('');}

function wrap(font,text,size,w){
  const out=[];for(const para of text.split(/\n/)){let line='';for(const word of para.split(/\s+/)){const t=line?line+' '+word:word;
    if(font.widthOfTextAtSize(t,size)<=w)line=t;else{if(line)out.push(line);line=word;}}out.push(line);}return out;
}

// Escreve texto no PDF: desenhado (fixo) ou como campo de formulário (editável no Chrome/Acrobat).
function escritor(doc,font,ink,editavel){
  const form=editavel?doc.getForm():null;let n=0;
  return {
    texto(pg,t,x,y,w,size,opt={}){t=safe(font,String(t||''));if(!t&&!editavel)return;
      if(!t)return; // campo vazio não vira campo
      const s=opt.fixo?size:fit(font,t,size,w);
      if(!editavel){pg.drawText(t,{x,y,size:s,font:opt.font||font,color:ink});return;}
      const f=form.createTextField('c'+(++n));f.setText(t);
      f.addToPage(pg,{x:x-1,y:y-s*0.3,width:w+2,height:s*1.35,borderWidth:0,borderColor:undefined,backgroundColor:undefined,textColor:ink,font:opt.font||font});
      f.setFontSize(s);
    },
    bloco(pg,t,x,yTopo,w,h,s){ // texto de várias linhas (anamnese)
      const lines=wrap(font,t,s,w);
      if(!editavel){let y=yTopo-s;for(const l of lines){if(y<yTopo-h-1)break;pg.drawText(l,{x,y,size:s,font,color:ink});y-=s*1.15;}return;}
      const f=form.createTextField('c'+(++n));f.enableMultiline();f.setText(t);
      f.addToPage(pg,{x:x-2,y:yTopo-h-2,width:w+6,height:h+3,borderWidth:0,borderColor:undefined,backgroundColor:undefined,textColor:ink,font});f.setFontSize(s);
    },
    fim(){if(editavel)form.updateFieldAppearances(font);}
  };
}

async function paginaChecklist(doc,font,bold,D){
  const val=k=>vD(D,k);const {rgb}=PDFLib;const {secoes,aviso,nomeTipo}=D.checklist||{secoes:[]};
  if(!secoes.length)throw new Error('Escolha o medicamento para montar o checklist.');
  const W=595.28,H=841.89,M=50;let pg=doc.addPage([W,H]);let y=H-M;
  const linha=(t,size,f=font,x=M,cor=rgb(0,0,0))=>{for(const l of wrap(f,safe(f,t),size,W-M-x)){if(y<M+30){pg=doc.addPage([W,H]);y=H-M;}pg.drawText(l,{x,y,size,font:f,color:cor});y-=size*1.35;}};
  linha('DOCUMENTOS NECESSÁRIOS — CEAF / SESA-PR',14,bold);y-=2;
  linha('Tipo: '+nomeTipo,12,bold,M,rgb(.04,.42,.8));y-=4;
  const dataBR=(()=>{const d=val('data');if(!d)return '';const [Y,Mo,D]=d.split('-');return `${D}/${Mo}/${Y}`;})();
  [['Paciente',val('nome')],['CNS',val('cnspac')],['Medicamento(s)',[1,2,3,4,5,6].map(i=>val('med'+i)).filter(Boolean).join('; ')],['CID-10',(val('cid').toUpperCase()+(val('diag')?' — '+val('diag'):''))],['Médico',val('medico')],['Data',dataBR]]
    .forEach(([k,v])=>{if(v)linha(k+': '+v,10);});
  y-=6;
  if(aviso){linha(aviso,10,bold,M,rgb(.6,.35,0));y-=4;}
  secoes.forEach(sec=>{y-=4;linha(sec.titulo,11,bold);
    sec.itens.forEach(it=>{const ls=wrap(font,safe(font,it),10,W-2*M-18);
      if(y-ls.length*13.5<M+30){pg=doc.addPage([W,H]);y=H-M;}
      if(!/^Nada específico/.test(it))pg.drawRectangle({x:M+2,y:y-1.5,width:9,height:9,borderWidth:.8,borderColor:rgb(0,0,0)});
      ls.forEach(l=>{pg.drawText(l,{x:M+18,y,size:10,font});y-=13.5;});y-=2;});});
  y-=8;linha('Fonte: consulta de medicamentos da SESA-PR'+(window.SESA&&SESA.data?' ('+SESA.data+')':'')+'. Conferir exigências atualizadas no site da SESA-PR.',8,font,M,rgb(.35,.35,.35));
}

// ---- Relatórios médicos específicos (SESA-PR) ----
// Relatório DM2 da dapagliflozina: entra quando há dapagliflozina e CID E11.x (modo CEAF).
const RELATORIOS={dm2:{arquivo:'ter/rel_dm2.pdf',titulo:'Relatório médico específico DM2 (dapagliflozina)'}};
function relatoriosDe(nomes,cidAt,modelo){
  if(modelo==='prsdor'||modelo==='fralda')return [];
  const temDapa=nomes.some(n=>semAc(n).replace(/^prsdor\s+/,'').startsWith('dapagliflozina'));
  return temDapa&&/^E11/.test(String(cidAt||'').trim().toUpperCase())?['dm2']:[];
}
// critérios de inclusão (para o formulário): rótulos na ordem do relatório
const REL_DM2_DCV=['Infarto agudo do miocárdio prévio','Cirurgia de revascularização do miocárdio prévia','Angioplastia prévia das coronárias',
  'Angina estável ou instável','Acidente vascular cerebral isquêmico prévio','Ataque isquêmico transitório prévio','Insuficiência cardíaca com fração de ejeção abaixo de 40%'];
// sugestões a partir do texto da anamnese (o médico confere)
function sugestoesRelDM2(anamnese){const t=semAc(anamnese);return {has:/hipertens|\bhas\b/.test(t),dlp:/dislipid/.test(t),tab:/tabagist/.test(t)&&!/ex-tabagist/.test(t),
  dcv:[/\biam\b|infarto/.test(t),/revasculariz/.test(t),/angioplast/.test(t),/angina/.test(t),/\bavc\b|acidente vascular/.test(t),/\bait\b|isquemico transitorio/.test(t),/insuficiencia cardiaca/.test(t)]};}
async function paginaRelDM2(doc,E,font,bold,D){
  const val=k=>vD(D,k);const {PDFDocument}=PDFLib;
  const r=await fetch((window.LME_BASE||'')+RELATORIOS.dm2.arquivo);if(!r.ok)throw new Error('Não foi possível carregar o relatório DM2');
  const src=await PDFDocument.load(await r.arrayBuffer());const [pg]=await doc.copyPages(src,[0]);doc.addPage(pg);
  const H=841.92,y=b=>H-b+2.2;                       // b = base do texto medida a partir do topo
  const X=(c,b)=>E.texto(pg,'X',c-2.65,y(b),6,8,{fixo:1});   // X (Helvetica 8) centrado entre os parênteses
  const T=(t,x,b,w,s=9)=>E.texto(pg,t,x,y(b),w,s);
  // data nos espaços "___/___/____": cada parte centrada no seu espaço (aceita dd/mm/aaaa, mm/aaaa ou aaaa)
  const DT=(txt,esp,b,s=8.5)=>{const p=String(txt||'').trim().split('/').filter(Boolean);if(!p.length)return;const pt=[null,null,null];
    if(p.length>=3){pt[0]=p[0];pt[1]=p[1];pt[2]=p[2];}else if(p.length===2){pt[1]=p[0];pt[2]=p[1];}else pt[2]=p[0];
    pt.forEach((t,i)=>{if(!t)return;const [a,z]=esp[i];const w=font.widthOfTextAtSize(t,s);E.texto(pg,t,a+Math.max(0,(z-a-w)/2),y(b)+1.5,z-a,s,{fixo:1});});};
  T(val('nome'),80,105.7,275);DT(val('nasc'),[[454.2,481.9],[484.8,501.4],[504.2,543.1]],105.7,9);
  T(val('cnspac'),75,119.4,280);
  const sx=val('sexo')||val('lab_sexo');if(sx==='F')X(395.5,119.4);if(sx==='M')X(462.75,119.4);
  T(val('idade')||val('lab_idade'),78,133.2,120);T(val('peso')?val('peso')+' kg':'',388,133.2,150);
  const CX={'E11.2':89.65,'E11.3':139,'E11.4':193.05,'E11.5':242.4,'E11.6':291.8,'E11.7':341.3,'E11.8':390.75,'E11.9':440.95};
  const cid=val('cid').toUpperCase();if(CX[cid])X(CX[cid],176.5);
  if(val('rel_decl'))X(50.5,193.8);
  [324.3,338.7,353.0,367.4,381.8,396.1,410.5].forEach((b,i)=>{if(val('rel_dcv'+(i+1)))X(55.45,b);});
  if(val('rel_has'))X(405.6,338.7);if(val('rel_dlp'))X(483.4,353.0);if(val('rel_tab'))X(487.85,367.4);
  if(val('rel_metsu')==='sim')X(336.65,442.4);if(val('rel_metsu')==='nao')X(380.5,442.4);
  if(val('rel_emuso')==='sim')X(338,464.4);if(val('rel_emuso')==='nao')X(381.85,464.4);
  // exames: data (por cima de __/__/__) e resultado
  const dt=val('lab_data'),num=v=>String(v||'').replace(/\s*mL\/min.*$/,'').trim();
  [[val('lab_glic'),528.1],[val('lab_hba1c')?num(val('lab_hba1c')).replace(/%$/,'')+'%':'',546.1],[num(val('lab_tfg')),575.2]].forEach(([v,b])=>{if(v){T(v,494,b,50);DT(dt,[[387.9,410.0],[418.4,435.1],[443.4,465.6]],b);}});
  // justificativas: a anamnese (até ~4 linhas; reduz a fonte se precisar)
  const an=safe(font,val('anamnese'));
  if(an){const PAUTAS=[650.6,668.6,686.6,704.6];let s=9,ls=wrap(font,an,s,500);
    while(ls.length>PAUTAS.length&&s>7){s-=.25;ls=wrap(font,an,s,500);}
    if(ls.length<=PAUTAS.length)ls.forEach((l,i)=>E.texto(pg,l,47,y(PAUTAS[i]+14),500,s,{fixo:1}));
    else{s=9;for(;s>=5.5;s-=.25){if(wrap(font,an,s,500).length*s*1.2<=70)break;}E.bloco(pg,an,47,H-651.5,500,70,s);}}
  T(val('medico'),128,751.3,260);T(val('crm'),420,751.3,75);T(val('ufcrm').toUpperCase(),516,751.3,30);
  const d=val('data');if(d){const [Y,M,Dd]=d.split('-');DT(`${Dd}/${M}/${Y}`,[[391.2,430.0],[432.9,471.7],[474.6,546.8]],768.5,9);}
}

// ---- TER que a ferramenta não preenche: link para baixar o modelo oficial (SESA-PR) ----
const PAGINA_SESA='https://api.saude.pr.gov.br/governo-digital/farmacia/consulta';
function tersSemModelo(nomes,cidAt,modelo){const out=[];if(modelo==='fralda')return out;
  nomes.map(n=>String(n||'').trim()).filter(Boolean).forEach(nome=>{if(tersDe([nome],cidAt,modelo).length)return;
    const {docs}=protocolosDe([nome],cidAt);let link='';
    docs.forEach(d=>d.docs.forEach(x=>{if(!link&&/termo de esclarecimento/i.test(x.d)&&/^https:\/\/www\.documentador\.pr\.gov\.br\//.test(x.link||''))link=x.link;}));
    out.push({med:nome,link:link||PAGINA_SESA,oficial:!!link});});
  return out;}

// ---- Fraldas descartáveis (Prefeitura de Guaíra, Anexo 1 do protocolo municipal) ----
// Só a parte do médico é preenchida; a parte de baixo ("Unidade de Saúde": CNS, D.N., endereço, telefone, parecer) fica para a unidade.
const FRALDA_CIDS=[['R32','Incontinência urinária não especificada'],['N39.4','Outras incontinências urinárias especificadas'],['R15','Incontinência fecal'],
  ['G30.9','Doença de Alzheimer não especificada'],['F00.9','Demência na doença de Alzheimer não especificada'],['F03','Demência não especificada'],
  ['I69.4','Sequelas de acidente vascular cerebral não especificado como hemorrágico ou isquêmico'],['G20','Doença de Parkinson'],
  ['G80.9','Paralisia cerebral não especificada'],['G82.2','Paraplegia não especificada'],['G82.5','Tetraplegia não especificada']];
const FRALDA_TEMPOS=['3 meses','6 meses','Uso contínuo'];
const FRASES_FRALDA=[{m:'acamado',f:'acamada'},{m:'restrito ao leito',f:'restrita ao leito'},{m:'restrito à cadeira de rodas',f:'restrita à cadeira de rodas'},
  {m:'incontinência urinária'},{m:'incontinência fecal'},{m:'incontinência urinária e fecal'},{m:'sem controle esfincteriano'},
  {m:'dependente para atividades de vida diária'},{m:'dependente para higiene pessoal'}];
const FRALDA_TAMANHOS={adulto:['P','M','G','XG'],crianca:['P','M','G','XG','XXG']};
const faixaFralda=idade=>{const i=parseInt(idade,10);return i>=0&&!isNaN(i)?(i<12?'crianca':'adulto'):'';};
// coordenadas medidas no formulário (b = linha de base a partir do topo, página A4 595,32 x 841,92)
const FR={arquivo:'ter/fraldas.pdf',H:841.92,
  just:[{x:173,b:297.9,w:361},{x:60,b:319.2,w:474},{x:60,b:340.3,w:474},{x:60,b:361.5,w:474}],
  tam:{adulto:{b:403.6,c:{P:170.99,M:212.26,G:257.87,XG:301.58}},crianca:{b:424.84,c:{P:175.7,M:216.93,G:262.54,XG:306.43,XXG:357.17}}},
  data:{b:466.7,esp:[[95.2,119.2],[122.5,140.5],[143.8,165]]}};
// quebra a justificativa nas 4 linhas do formulário (a 1ª começa depois de "Justificativa médica:")
function linhasFralda(texto,font,s){const ws=FR.just.map(j=>j.w);const out=[];
  for(const para of String(texto||'').split(/\n/)){let line='';for(const word of para.split(/\s+/)){if(!word)continue;const t=line?line+' '+word:word;
      if(font.widthOfTextAtSize(t,s)<=ws[Math.min(out.length,ws.length-1)])line=t;else{if(line)out.push(line);line=word;}}out.push(line);}
  while(out.length&&!out[out.length-1])out.pop();return out;}
function medidaFralda(texto,font){font=font||fonteMedida();const t0=String(texto||'');if(!t0.trim())return {s:10.5,cabe:true,linhas:[]};
  if(!font)return {s:10.5,cabe:t0.length<=330,linhas:[]};const t=safe(font,t0);
  for(let s=10.5;s>=7.5;s-=.25){const l=linhasFralda(t,font,s);if(l.length<=FR.just.length)return {s,cabe:true,linhas:l};}
  return {s:7.5,cabe:false,linhas:linhasFralda(t,font,7.5).slice(0,FR.just.length)};}
async function pdfFralda(D){
  const val=k=>vD(D,k);const {PDFDocument,StandardFonts,rgb}=PDFLib;
  const doc=await PDFDocument.load(await base(FR.arquivo));const pg=doc.getPage(0);
  const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const E=escritor(doc,font,rgb(0,0,.35),!!D.editavel);const Y=b=>FR.H-b;
  E.texto(pg,val('estab'),154,Y(158.3),380,10.5);
  E.texto(pg,val('nome'),154,Y(172.6),380,10.5);
  const cid=val('fr_cid').toUpperCase();E.texto(pg,[cid,val('fr_diag')].filter(Boolean).join(' — '),156,Y(234.2),378,10.5);
  E.texto(pg,val('fr_tempo'),138,Y(255.5),396,10.5);
  const m=medidaFralda(val('fr_just'),font);m.linhas.forEach((l,i)=>{const j=FR.just[i];E.texto(pg,l,j.x,Y(j.b),j.w,m.s,{fixo:1});});
  const fx=FR.tam[val('fr_faixa')],x=fx&&fx.c[val('fr_tam')];if(x)E.texto(pg,'X',x-3.4,Y(fx.b),8,10,{font:bold,fixo:1});
  const d=val('data');if(d){const [A,M,Dd]=d.split('-');[Dd,M,A].forEach((t,i)=>{const [a,z]=FR.data.esp[i];const s=fit(font,t,10,z-a-1);const w=font.widthOfTextAtSize(t,s);
    E.texto(pg,t,a+(z-a-w)/2,Y(FR.data.b)+1.5,w+1,s,{fixo:1});});}
  E.fim();return await doc.save();}
function conferenciaFralda(D){const val=k=>vD(D,k),av=[];
  if(!val('estab'))av.push('Falta a unidade de saúde (card "Médico e estabelecimento")');
  if(!val('nome'))av.push('Falta o nome do paciente');
  if(!val('fr_cid'))av.push('Falta o diagnóstico/CID');
  if(!val('fr_tempo'))av.push('Falta o tempo de uso');
  if(!val('fr_just'))av.push('Falta a justificativa médica');
  else if(!medidaFralda(val('fr_just')).cabe)av.push('Justificativa longa demais: não cabe nas linhas do formulário e o final sairia cortado. Encurte o texto.');
  if(!val('fr_faixa')||!val('fr_tam'))av.push('Falta marcar o tamanho da fralda');
  else if(!FRALDA_TAMANHOS[val('fr_faixa')].includes(val('fr_tam')))av.push('Tamanho '+val('fr_tam')+' não existe para adulto (só para criança)');
  const fi=faixaFralda(val('idade'));if(fi&&val('fr_faixa')&&fi!==val('fr_faixa'))av.push('Fralda de '+(val('fr_faixa')==='crianca'?'criança':'adulto')+' para paciente de '+val('idade')+' anos — confira');
  if(val('data')){const hoje=new Date();hoje.setHours(0,0,0,0);const dd=new Date(val('data')+'T00:00:00');if(dd>hoje)av.push('Data no futuro');else if((hoje-dd)/864e5>30)av.push('Data com mais de 30 dias');}
  return av;}

// ---- Validação de CNS e CPF (dígitos verificadores) ----
function cnsValido(v){const d=soDig(v);if(d.length!==15||!/^[1-2789]/.test(d))return false;let s=0;for(let i=0;i<15;i++)s+=(+d[i])*(15-i);return s%11===0;}
function cpfValido(v){const d=soDig(v);if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
  const dv=n=>{let s=0;for(let i=0;i<n;i++)s+=(+d[i])*(n+1-i);const r=(s*10)%11;return r===10?0:r;};return dv(9)===+d[9]&&dv(10)===+d[10];}

// ---- Conferência final (só alerta; não impede gerar) ----
// Devolve a lista de avisos sobre o que a farmácia costuma barrar.
function conferenciaDe(D){
  if(D.modelo==='fralda')return conferenciaFralda(D);
  const val=k=>vD(D,k),av=[];const P=D.modelo==='prsdor';
  // documentos
  if(val('cnspac')&&!cnsValido(val('cnspac')))av.push('CNS do paciente parece inválido (dígito verificador): '+val('cnspac'));
  if(val('docnum')){if(val('doctipo')==='0'&&!cpfValido(val('docnum')))av.push('CPF do paciente (campo 21) parece inválido: '+val('docnum'));
    if(val('doctipo')==='1'&&!cnsValido(val('docnum')))av.push('CNS do paciente (campo 21) parece inválido: '+val('docnum'));}
  if(val('cnsmed')&&!cnsValido(val('cnsmed')))av.push('CNS do médico parece inválido: '+val('cnsmed'));
  // peso e altura
  const pe=numBR(val('peso')),al=numBR(val('altura'));
  if(val('peso')&&!(pe>=2&&pe<=350))av.push('Peso fora do esperado: '+val('peso')+' kg');
  if(val('altura')&&!(al>=40&&al<=230))av.push('Altura fora do esperado: '+val('altura')+' cm'+(al>0&&al<3?' (parece estar em metros)':''));
  // medicamentos e quantidades
  for(let i=1;i<=6;i++){const m=val('med'+i);if(!m)continue;const faltam=[1,2,3,4,5,6].filter(k=>!val(`q${i}_${k}`));
    if(faltam.length===6)av.push(m.split('(')[0].trim()+': sem quantidade');
    else if(faltam.length)av.push(m.split('(')[0].trim()+': falta quantidade no '+faltam.map(k=>k+'º').join(', ')+' mês');}
  // CID x protocolo
  const nomes=[1,2,3,4,5,6].map(i=>val('med'+i)).filter(Boolean);
  if(!P&&val('cid')&&nomes.length){const {cids}=protocolosDe(nomes,val('cid'));if(cids.size&&!cids.has(val('cid').toUpperCase()))av.push('CID '+val('cid').toUpperCase()+' não está entre os aceitos no protocolo deste medicamento');}
  if(!P&&val('anamnese')&&!medidaAnamnese(val('anamnese')).cabe)av.push('Anamnese longa demais: não cabe no campo 11 e o final sairia cortado. Encurte o texto.');
  // data da solicitação
  if(val('data')){const hoje=new Date();hoje.setHours(0,0,0,0);const d=new Date(val('data')+'T00:00:00');
    if(d>hoje)av.push('Data da solicitação no futuro');else if((hoje-d)/864e5>30)av.push('Data da solicitação tem mais de 30 dias');}
  // TER sem modelo automático
  tersSemModelo(nomes,val('cid'),D.modelo).forEach(t=>av.push('Sem TER automático para '+t.med.split('(')[0].trim()+': lembre de anexar o TER impresso à parte'));
  return av;
}

// ---- Conferência dos dados do médico (nome, CNS, CRM e UF sempre do MESMO médico) ----
// Médico cadastrado: CNS, CRM e UF vêm obrigatoriamente do cadastro dele.
// CNS ou CRM de um médico cadastrado junto com o nome de outra pessoa: bloqueia (devolve o erro).
const soDig=v=>String(v||'').replace(/\D/g,'');
function conferirMedico(D){
  const nome=norm(D.medico),cns=soDig(D.cnsmed),crm=soDig(D.crm);
  const p=MEDICOS.find(m=>norm(m.nome)===nome);
  if(p){D.medico=p.nome;D.cnsmed=p.cod;D.crm=p.crm;D.ufcrm=p.uf;return '';}
  const dono=MEDICOS.find(m=>(cns&&soDig(m.cod)===cns)||(crm&&m.crm&&soDig(m.crm)===crm));
  if(dono)return 'Dados do médico não conferem: o nome é "'+(D.medico||'(vazio)')+'", mas o '+(cns&&soDig(dono.cod)===cns?'CNS':'CRM')+' é de '+titulo(dono.nome)+'. Escolha o médico novamente no card "Médico e estabelecimento".';
  return '';
}

// Gera o PDF (LME + TERs + checklist) a partir de um objeto de dados D (mesmos nomes dos campos do formulário)
// mais: D.modelo ('ceaf'|'prsdor'), D.ters (lista), D.editavel, D.incluirChecklist, D.checklist ({secoes,aviso,nomeTipo}).
async function gerarPDF(D,opts={}){
  D=Object.assign({},D);if(D.modelo==='fralda')return await pdfFralda(D);const erroMed=conferirMedico(D);if(erroMed)throw new Error(erroMed);
  const val=k=>vD(D,k);
  const {PDFDocument,StandardFonts,rgb,PDFName}=PDFLib;
  const editavel=!!D.editavel;
  if(opts.soChecklist){const doc=await PDFDocument.create();const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
    await paginaChecklist(doc,font,bold,D);return await doc.save();}
  const P=D.modelo==='prsdor';
  const doc=await PDFDocument.load(await base(P?'lme-prsdor.pdf':'lme-2026.pdf'));
  const pg=doc.getPage(0);
  // remove campos interativos do formulário original (botões, menus) — o layout impresso está no conteúdo da página
  pg.node.delete(PDFName.of('Annots')); if(doc.catalog.has(PDFName.of('AcroForm')))doc.catalog.delete(PDFName.of('AcroForm'));
  const font=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(0,0,.35);const E=escritor(doc,font,ink,editavel);
  const txt=(t,x,y,w,size=10,f=font)=>E.texto(pg,t,x,y,w,size,{font:f});
  const mark=(grp,v)=>{const p=RADIO[grp][v];if(!p)return;E.texto(pg,'X',p[0]+.6,p[1]+1.2,8,8.5,{font:bold,fixo:1});};

  if(P){
  // ---- LME do Programa Paraná Sem Dor (coordenadas medidas no modelo SESA-PR, Carta 612x792) ----
  const X=(x,y,sz=8.5)=>E.texto(pg,'X',x,y,8,sz,{font:bold,fixo:1});
  txt(val('cnes'),66,629,125,11);
  txt(val('estab'),198,629,264);
  txt(val('nome'),64,607,398,11);
  txt(val('nomesocial'),64,585,398);
  txt(val('mae'),64,562,398,11);
  txt(val('peso'),480,583,52);
  txt(val('altura'),480,559,52);
  const PROWS=[276.5,294.2,311,327.9,345.5,363.8],PCOLS=[373.9,402.2,434.2,464.8,494.2,523.0],PCOLW=[28.3,32,30.6,29.4,28.8,31];
  for(let i=1;i<=6;i++){const y=792-PROWS[i-1];
    txt(val('med'+i),83,y,288,9);
    for(let m=1;m<=6;m++){const q=val(`q${i}_${m}`);if(q){const s=fit(font,q,9,PCOLW[m-1]-3);const w=font.widthOfTextAtSize(q,s);E.texto(pg,q,PCOLS[m-1]+(PCOLW[m-1]-w)/2,y,w+1,s,{fixo:1});}}}
  if(val('pcid')==='R52.1')X(66.6,399.5);
  if(val('pcid')==='R52.2')X(95.4,399.5);
  [[234,24],[261,20],[283,20],[306,20]].forEach(([x,w],k)=>txt(val('cidsec'+(k+1)).toUpperCase(),x,400,w,8.5));
  if(val('dor30')==='sim')X(191.3,367,7);
  if(val('dor30')==='nao')X(218.3,367,7);
  const eva=+val('eva');if(eva>=1&&eva<=10)X(241.3+(eva-1)*16,356,7);
  if(val('refrat')==='nao')X(306.3,345,7);
  if(val('refrat')==='sim')X(336.8,345,7);
  txt(val('refratquais'),110,336.5,222,9);
  // centros dos quadradinhos medidos no modelo (x, y a partir do topo); o X (Helvetica-Bold 8,5) é centralizado neles
  const C=(cx,cy)=>[cx-2.83,792-cy-3.05];
  const XP={trat:{0:C(72.5,482.7),1:C(112.2,482.8)},incapaz:{0:C(73.2,537.6),1:C(108.6,537.2)},
    por:{0:C(245.0,634.5),1:C(290.5,634.3),2:C(362.4,634.2),3:C(485.4,634.0),4:C(72.0,647.7)},
    raca:{0:C(71.5,676.6),1:C(121.6,679.1),2:C(71.6,688.3),3:C(121.7,690.7),4:C(71.7,702.5)},doctipo:{0:C(71.6,727.0),1:C(112.2,726.8)}};
  const xm=(g)=>{const v=val(g);if(v!==''&&XP[g][v])X(...XP[g][v]);};
  xm('trat');txt(val('tratdesc'),165,306,385,9);
  xm('incapaz');txt(val('resp'),322,251,224,9);
  txt(val('medico'),63,208,328,11);
  txt(val('cnsmed'),63,182,230,11);
  const d=val('data'); if(d){const [Y,M,D]=d.split('-');txt(`${D}/${M}/${Y}`,306,182,85,11);}
  xm('por');txt(val('outronome'),152,143,200,9);txt(val('outrocpf'),390,143,160,9);
  xm('raca');txt(val('etnia'),212,100,150,9);
  txt(val('tel1'),388,109,160);txt(val('tel2'),388,92,160);
  xm('doctipo');txt(val('docnum'),155,62,210);
  txt(val('email'),63,40,310);
  }else{
  txt(val('cnes'),42,649,160,11);
  txt(val('estab'),210,649,343);
  txt(val('nome'),40,621,424,11);
  txt(val('peso'),483,620,52);
  txt(val('mae'),42,595,421,11);
  txt(val('altura'),484,594,52);
  for(let i=1;i<=6;i++){
    const y=ROWY[i-1]+5;
    txt(val('med'+i),60,y,306,9);
    for(let m=1;m<=6;m++){const q=val(`q${i}_${m}`);if(q){const s=fit(font,q,9,COLW[m-1]-3);const w=font.widthOfTextAtSize(q,s);E.texto(pg,q,COLS[m-1]+(COLW[m-1]-w)/2,y,w+1,s,{fixo:1});}}
  }
  txt(val('cid').toUpperCase(),42,424,58,11,bold);
  txt(val('diag'),108,424,450);
  // anamnese com quebra de linha e redução de fonte
  const an=safe(font,val('anamnese')); if(an){
    const {s}=medidaAnamnese(an,font);
    E.bloco(pg,an,40,402,ANAM.w,ANAM.h,s);
  }
  if(val('trat')!=='')mark('trat',val('trat'));
  txt(val('tratdesc'),146,326,410,9);
  if(val('incapaz')!=='')mark('incapaz',val('incapaz'));
  txt(val('resp'),314,268,244,9);
  txt(val('medico'),39,220,348,11);
  txt(val('cnsmed'),39,191,248,11);
  var d=val('data'); if(d){const [Y,M,D]=d.split('-');txt(`${D}/${M}/${Y}`,297,191,75,11);}
  if(val('por')!=='')mark('por',val('por'));
  txt(val('outronome'),134,152,222,9);
  txt(val('outrocpf'),380,150,184,9);
  if(val('raca')!=='')mark('raca',val('raca'));
  txt(val('etnia'),198,108,170,9);
  txt(val('tel1'),384,115,174);
  txt(val('tel2'),384,95,174);
  if(val('doctipo')!=='')mark('doctipo',val('doctipo'));
  txt(val('docnum'),180,64,190);
  txt(val('email'),42,41,330);
  }
  // ---- TERs marcados, depois do LME ----
  const d2=val('data');const dataBR=d2?(()=>{const [Y,M,D]=d2.split('-');return `${D}/${M}/${Y}`;})():'';
  const incapaz=val('incapaz')==='1';
  const vTer={autoriza_nao:'X',paciente_eu:val('nome'),medico_linha:val('medico'),local:val('cidade').toUpperCase(),data:dataBR,nome:val('nome'),cns:val('cnspac'),
    responsavel:incapaz?val('resp'):'',medico:val('medico'),crm:val('crm'),uf:val('ufcrm').toUpperCase(),data_medico:dataBR};
  for(const k of (D.ters||[])){
    const g=TERS[k];const r=await fetch((window.LME_BASE||'')+'ter/'+g.arquivo);if(!r.ok)throw new Error('Não foi possível carregar '+g.titulo);
    const src=await PDFDocument.load(await r.arrayBuffer());
    const pgs=await doc.copyPages(src,src.getPageIndices());pgs.forEach(p=>doc.addPage(p));
    // TER do Paraná Sem Dor: marca o(s) medicamento(s) escolhido(s) em "( ) codeína ( ) morfina ( ) metadona ( ) gabapentina"
    // lista "( ) medicamento" do TER (Paraná Sem Dor, epilepsia...): marca o(s) medicamento(s) do LME
    const meds=[1,2,3,4,5,6].map(i=>semAc(val('med'+i)).replace(/^prsdor\s+/,''));
    Object.keys(g.campos).filter(f=>f.startsWith('chk_')).forEach(f=>{const k=f.slice(4).replace(/_/g,' ');vTer[f]=meds.some(x=>x.startsWith(k))?'X':'';});
    Object.entries(g.campos).forEach(([f,c])=>E.texto(pgs[c.p],f==='local'&&g.localData?[vTer.local,vTer.data].filter(Boolean).join(', '):vTer[f],c.x,c.y,c.w,c.s));
  }
  for(const k of (D.relatorios||[]))if(k==='dm2')await paginaRelDM2(doc,E,font,bold,D);
  if(D.incluirChecklist)await paginaChecklist(doc,font,bold,D);
  E.fim();
  return await doc.save();
}

// Nome padronizado: "LME - Medicamento - Paciente - DD-MM-AAAA.pdf"
function nomeArquivoDe(D,prefixo){
  const val=k=>vD(D,k);
  // sem acentos: alguns navegadores descartam o nome do arquivo quando ele tem acento
  const limpa=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\\/:*?"<>|]/g,'').replace(/\s+/g,' ').trim();
  if(D.modelo==='fralda')prefixo='Fraldas';
  const med=D.modelo==='fralda'?'':limpa((val('med1')||'').split('(')[0])||'medicamento';
  const d=val('data');const dt=d?d.split('-').reverse().join('-'):'';
  return [prefixo,med,limpa(val('nome'))||'paciente',dt].filter(Boolean).join(' - ')+'.pdf';
}

