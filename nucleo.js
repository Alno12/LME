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
  d.endereco=parseEndereco(get(/^Endere[cç]o\s*:/i));d.complemento=complementoDe(t);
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
  if(modelo==='fralda'||modelo==='crie')return [];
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
const RELATORIOS={dm2:{arquivo:'ter/rel_dm2.pdf',titulo:'Relatório médico específico DM2 (dapagliflozina)'},
  alz:{arquivo:'ter/rel_alzheimer.pdf',titulo:'Relatório médico específico — Doença de Alzheimer'},meem:{arquivo:'ter/meem.pdf',titulo:'Mini-Exame do Estado Mental (MEEM)'},cdr:{arquivo:'ter/cdr.pdf',titulo:'Escala CDR (Clinical Dementia Rating)'}};
function relatoriosDe(nomes,cidAt,modelo){
  if(modelo==='prsdor'||modelo==='fralda'||modelo==='crie')return [];
  const temDapa=nomes.some(n=>semAc(n).replace(/^prsdor\s+/,'').startsWith('dapagliflozina'));
  const out=temDapa&&/^E11/.test(String(cidAt||'').trim().toUpperCase())?['dm2']:[];
  if(alzMeds(nomes).length)out.push('alz','meem','cdr');
  return out;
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
function tersSemModelo(nomes,cidAt,modelo){const out=[];if(modelo==='fralda'||modelo==='crie')return out;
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

// ---- Doença de Alzheimer: relatório específico, MEEM e CDR (SESA-PR; PCDT: Portaria Conjunta SAES/SECTICS 27/2025) ----
// Entram quando o LME tem donepezila, galantamina, rivastigmina ou memantina. Declarações (NIA-AA, sem critérios de exclusão)
// nunca vêm marcadas: o médico marca.
const ALZ_MEDS=['donepezila','galantamina','rivastigmina','memantina'];
const alzMeds=nomes=>ALZ_MEDS.filter(m=>(nomes||[]).some(n=>semAc(n).replace(/^prsdor\s+/,'').trim().startsWith(m)));
const ALZ_INC={alz:'az_inc_rel',meem:'az_inc_meem',cdr:'az_inc_cdr'};
// relatórios que vão no PDF: os que se aplicam e estão marcados para incluir
function relatoriosEscolhidos(D,nomes,cid,modelo){return relatoriosDe(nomes,cid,modelo).filter(k=>k==='dm2'?!!vD(D,'rel_incluir'):vD(D,ALZ_INC[k])==='1');}
const MEEM_ITENS=[['Orientação no tempo (ano, estação, dia da semana, dia do mês, mês)',5],['Orientação no espaço (país, estado, cidade, local, andar)',5],
  ['Registro: pente, rua, azul',3],['Atenção e cálculo (100−7 ou dígitos)',5],['Evocação das 3 palavras',3],['Nomear lápis e relógio',2],
  ['Repetir "nem aqui, nem ali, nem lá"',1],['Comando de 3 estágios',3],['Ler e executar "feche os olhos"',1],['Escrever uma frase',1],['Copiar o desenho',1]];
const CDR_DOMINIOS=['Memória','Orientação','Julgamento e solução de problemas','Assuntos na comunidade','Lar e passatempos','Cuidados pessoais'];
const CDR_NIVEIS=[['0','0 — saudável'],['0.5','0,5 — questionável'],['1','1 — leve'],['2','2 — moderada'],['3','3 — grave']];
const cdrTxt=v=>String(v||'').replace('.',',');
// CDR global pelas regras de Morris (memória é a categoria principal) — sugestão; o médico confirma
function cdrGlobal(vals){const n=(vals||[]).map(v=>v===''||v==null?NaN:+v);if(n.length!==6||n.some(isNaN))return null;const M=n[0],S=n.slice(1);
  if(M===0)return S.filter(s=>s>=.5).length>=2?.5:0;
  if(M===.5)return S.filter(s=>s>=1).length>=3?1:.5;
  if(S.filter(s=>s===M).length>=3)return M;
  const acima=S.filter(s=>s>M),abaixo=S.filter(s=>s<M);let r=M;
  const moda=a=>{const f={};a.forEach(v=>f[v]=(f[v]||0)+1);return Object.keys(f).map(Number).sort((x,y)=>f[y]-f[x]||Math.abs(x-M)-Math.abs(y-M))[0];};
  if(acima.length>=3&&abaixo.length<2)r=moda(acima);else if(abaixo.length>=3&&acima.length<2)r=moda(abaixo);
  if(M>=1&&r===0)r=.5;return r;}
// critérios de inclusão do relatório (faixa do MEEM: a = mais de 4 anos de escolaridade; b = até 4 anos)
const ALZ_CRIT={L1:{t:'Leve — monoterapia (donepezila, galantamina ou rivastigmina)',cdr:1,a:[12,24],b:[8,21]},
  M1:{t:'Moderada — memantina + donepezila, galantamina ou rivastigmina',cdr:2,a:[12,19],b:[8,15]},
  M2:{t:'Moderada — monoterapia (donepezila, galantamina ou rivastigmina)',cdr:2,a:[12,24],b:[8,21]},
  G1:{t:'Grave — monoterapia (memantina ou donepezila)',cdr:3,a:[5,11],b:[3,7]},
  G2:{t:'Grave — memantina + donepezila',cdr:3,a:[5,11],b:[3,7]}};
function criterioAlz(meds,cdr){const ic=meds.filter(m=>m!=='memantina'),me=meds.includes('memantina'),dn=meds.includes('donepezila');cdr=cdr===''||cdr==null?NaN:+cdr;
  if(cdr===1)return ic.length===1&&!me?'L1':'';
  if(cdr===2)return ic.length===1&&me?'M1':ic.length===1&&!me?'M2':'';
  if(cdr===3){if(me&&dn&&meds.length===2)return 'G2';if(meds.length===1&&(me||dn))return 'G1';}
  return '';}
const faixaMEEM=(crit,esc)=>{const c=ALZ_CRIT[crit];if(!c||esc===''||esc==null||isNaN(+esc))return null;return +esc>4?c.a:c.b;};
const medsDe=D=>[1,2,3,4,5,6].map(i=>vD(D,'med'+i)).filter(Boolean);
const partesISO=iso=>{const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?[m[3],m[2],m[1]]:null;};
const partesBR=t=>{const m=String(t||'').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);return m?[m[1],m[2],m[3]]:null;};
async function paginaDe(doc,arq){const src=await PDFLib.PDFDocument.load(await base(arq));const [pg]=await doc.copyPages(src,[0]);doc.addPage(pg);return pg;}
// data em "___/___/___": cada parte centrada no seu espaço
function dataNosEspacos(E,pg,font,partes,esp,y,s){if(!partes)return;partes.forEach((t,i)=>{const [a,z]=esp[i];const sz=fit(font,t,s,z-a-1);const w=font.widthOfTextAtSize(t,sz);E.texto(pg,t,a+(z-a-w)/2,y+1.2,w+1,sz,{fixo:1});});}
async function paginaRelAlz(doc,E,font,bold,D){const val=k=>vD(D,k);const pg=await paginaDe(doc,RELATORIOS.alz.arquivo);const H=841.92,Y=b=>H-b;
  const X=(c,b)=>E.texto(pg,'X',c-2.67,Y(b),6,8,{font:bold,fixo:1});const T=(t,x,b,w,s=9)=>E.texto(pg,t,x,Y(b),w,s);
  const CX={'G30.0':85.77,'G30.1':131.27,'G30.8':176.57,'F00.0':224.47,'F00.1':268.57,'F00.2':312.42};if(CX[val('cid').toUpperCase()])X(CX[val('cid').toUpperCase()],61.2);
  const MX={donepezila:65.97,galantamina:141.97,rivastigmina:219.97,memantina:302.47};alzMeds(medsDe(D)).forEach(m=>X(MX[m],93.9));
  T(val('nome'),88,126.5,392);T(soDig(val('cnspac')),80,142.9,188);
  dataNosEspacos(E,pg,font,partesBR(val('nasc')||val('cr_nasc')),[[400.9,436],[438.6,483.5],[486.1,521.2]],Y(142.9),9);
  const esc=val('az_esc');if(esc!==''&&!isNaN(+esc))X(+esc<=4?67.27:214.7,175.7);
  if(val('az_niaaa')==='1')X(64.77,224.7);
  if(val('az_cdr')!==''){T(cdrTxt(val('az_cdr')),84,257.4,17);dataNosEspacos(E,pg,font,partesISO(val('az_cdata')||val('data')),[[150.2,185.3],[187.6,232.8],[235.2,270.5]],Y(257.4),9);}
  if(val('az_meem')!==''){T(val('az_meem'),89,290,22);dataNosEspacos(E,pg,font,partesISO(val('az_mdata')||val('data')),[[152.6,187.9],[190.3,235.5],[237.8,272.9]],Y(290),9);}
  const CB={L1:[64.77,337.8],M1:[64.77,401.7],M2:[67.27,444.4],G1:[64.77,508.2],G2:[63.47,551]};const c=CB[val('az_crit')];if(c)X(c[0],c[1]);
  if(val('az_semexcl')==='1')X(63.47,730.5);
  T(val('medico'),157,745.8,284,8.5);T(val('crm'),83,755.7,80,8.5);T(val('ufcrm').toUpperCase(),187,755.7,52,8.5);
  dataNosEspacos(E,pg,font,partesISO(val('data')),[[400.5,424.3],[426.6,455],[457.2,480.8]],Y(779.2),8);}
async function paginaMEEM(doc,E,font,bold,D){const val=k=>vD(D,k);const pg=await paginaDe(doc,RELATORIOS.meem.arquivo);const H=842.04,Y=b=>H-b;
  const C=(t,a,z,b,s,f)=>{t=String(t||'').trim();if(!t)return;const w=(f||font).widthOfTextAtSize(t,s);E.texto(pg,t,a+(z-a-w)/2,Y(b),w+1,s,{font:f||font,fixo:1});};
  E.texto(pg,val('nome'),152,Y(130.3),320,11);
  dataNosEspacos(E,pg,font,partesISO(val('az_mdata')||val('data')),[[148.2,166.2],[169.6,187.6],[190.9,216]],Y(144.1),10);
  C(val('az_esc'),285.8,327.9,157.9,11);C(val('az_mvezes'),373.6,397.8,301.7,10);
  [221.1,237.5,286.1,342.6,383.3,416.1,432.4,456.7,481,497.3,543.1].forEach((b,i)=>C(val('az_m'+(i+1)),506.3,535.1,b,11));
  C(val('az_meem'),506.3,535.1,588.8,11,bold);}
async function paginaCDR(doc,E,font,bold,D){const val=k=>vD(D,k);const pg=await paginaDe(doc,RELATORIOS.cdr.arquivo);const H=792;
  // o formulário é desenhado deitado (texto de baixo para cima): escreve girado 90°, sempre fixo
  const {rgb,degrees}=PDFLib;const ink=rgb(0,0,.35),R=degrees(90);
  const W=(t,xb,ini,fim,s,f)=>{t=safe(font,String(t||'').trim());if(!t)return;f=f||font;const sz=fit(f,t,s,ini-fim-1);const w=f.widthOfTextAtSize(t,sz);
    pg.drawText(t,{x:xb,y:H-ini+Math.max(0,(ini-fim-w)/2),size:sz,font:f,color:ink,rotate:R});};
  const nome=val('nome');if(nome){const t=safe(font,nome);pg.drawText(t,{x:99.3,y:H-680,size:fit(font,t,8,124),font,color:ink,rotate:R});}
  const dp=partesISO(val('az_cdata')||val('data'));if(dp)[[683.3,671.8],[669.8,658.3],[656.4,637]].forEach(([a,z],i)=>W(dp[i],107.4,a,z,7.5));
  W(cdrTxt(val('az_cdr')),116.4,667.2,652.1,8,bold);
  const linhas=[148.3,208.8,260.9,324.5,390,449.8,479.5],cols={'0':[551.3,670.8],'0.5':[431.5,551.3],'1':[312,431.5],'2':[192.2,312],'3':[72.5,192.2]};
  for(let d=0;d<6;d++){const c=cols[val('az_c'+(d+1))];if(!c)continue;const x0=linhas[d]+1.6,x1=linhas[d+1]-1.6,t0=c[0]+1.6,t1=c[1]-1.6;
    pg.drawRectangle({x:x0,y:H-t1,width:x1-x0,height:t1-t0,borderColor:ink,borderWidth:1.6});}}
function conferenciaAlz(D){const val=k=>vD(D,k),av=[];const R=D.relatorios||[];if(!R.some(k=>k in ALZ_INC))return av;
  const meds=alzMeds(medsDe(D));const esc=val('az_esc');
  if(esc==='')av.push('Alzheimer: falta a escolaridade (anos completos de estudo)');
  if(val('az_meem')==='')av.push('Alzheimer: falta o escore do MEEM');else if(!(+val('az_meem')>=0&&+val('az_meem')<=30))av.push('Alzheimer: MEEM fora de 0–30: '+val('az_meem'));
  const sug=cdrGlobal([1,2,3,4,5,6].map(i=>val('az_c'+i)));
  if(val('az_cdr')==='')av.push('Alzheimer: falta o escore final do CDR');else if(sug!=null&&+val('az_cdr')!==sug)av.push('Alzheimer: CDR final '+cdrTxt(val('az_cdr'))+' diferente do calculado pelos domínios ('+cdrTxt(sug)+') — confira');
  if(R.includes('alz')){
    if(!(val('nasc')||val('cr_nasc')))av.push('Relatório de Alzheimer: falta a data de nascimento');
    if(!/^(G30\.[018]|F00\.[012])$/.test(val('cid').toUpperCase()))av.push('Relatório de Alzheimer: o CID '+(val('cid')||'(vazio)')+' não está entre os do relatório (G30.0, G30.1, G30.8, F00.0, F00.1, F00.2)');
    const crit=val('az_crit');
    if(!crit)av.push('Relatório de Alzheimer: nenhum critério de inclusão marcado'+(val('az_cdr')!==''&&!criterioAlz(meds,val('az_cdr'))?' — a combinação de medicamentos com CDR '+cdrTxt(val('az_cdr'))+' não se enquadra no PCDT':''));
    else{const c=ALZ_CRIT[crit];if(val('az_cdr')!==''&&+val('az_cdr')!==c.cdr)av.push('Relatório de Alzheimer: critério marcado pede CDR = '+c.cdr+', e o CDR é '+cdrTxt(val('az_cdr')));
      const f=faixaMEEM(crit,esc),m=val('az_meem');if(f&&m!==''&&(+m<f[0]||+m>f[1]))av.push('Relatório de Alzheimer: MEEM '+m+' fora da faixa do critério ('+f[0]+' a '+f[1]+' para '+(+esc>4?'mais de':'até')+' 4 anos de escolaridade)');}
    if(val('az_niaaa')!=='1')av.push('Relatório de Alzheimer: não marcado "Atende diagnóstico de Doença de Alzheimer provável (NIA-AA/ABN)"');
    if(val('az_semexcl')!=='1')av.push('Relatório de Alzheimer: não marcada a declaração de que não há critérios de exclusão');}
  return av;}
// cartão "Doença de Alzheimer" (o mesmo nos dois modos). o: {lbl, hint, meds(): nomes dos medicamentos do LME}
function montarCartaoAlz(box,o){o=o||{};const F=box.closest('form');const q=n=>F.querySelector('[name="'+n+'"]');
  const h=(tag,props,...f)=>{const e=document.createElement(tag);Object.assign(e,props||{});e.append(...f);return e;};
  const lab=t=>h('label',{className:o.lbl||''},t);const hint=t=>h('div',{className:o.hint||'hint'},t);
  const ck=(name,t,on)=>{const c=h('input',{type:'checkbox',name,checked:!!on,defaultChecked:!!on});c.style.cssText='width:auto;min-height:0';return h('label',{className:'az-ck'},c,' '+t);};
  const sel=(name,ops)=>{const s=h('select',{name});[['','—']].concat(ops).forEach(([v,t])=>s.append(h('option',{value:v},t)));return s;};
  const campo=(rot,el,cls)=>h('div',{className:'az-c'+(cls?' '+cls:'')},lab(rot),el);
  box.append(h('div',{className:'az-incs'},ck('az_inc_rel','Relatório específico',1),ck('az_inc_meem','MEEM',1),ck('az_inc_cdr','Escala CDR',1)));
  const g=h('div',{className:'az-grid'});g.append(campo('Escolaridade (anos completos de estudo) *',h('input',{name:'az_esc',inputMode:'numeric',maxLength:2})));box.append(g);
  // MEEM
  const mg=h('div',{className:'az-meem'});
  MEEM_ITENS.forEach(([t,mx],i)=>mg.append(h('label',{className:'az-item'},h('span',{},t+' '),h('input',{name:'az_m'+(i+1),inputMode:'numeric',maxLength:1,placeholder:'0–'+mx}))));
  const tot=h('input',{name:'az_meem',inputMode:'numeric',maxLength:2});
  box.append(lab('MEEM — pontos de cada item (opcional; o total soma sozinho) *'),mg,
    h('div',{className:'az-grid'},campo('Total do MEEM (0–30)',tot),campo('Nº de vezes (registro)',h('input',{name:'az_mvezes',inputMode:'numeric',maxLength:1})),campo('Data do MEEM',h('input',{name:'az_mdata',type:'date'}))));
  // CDR
  const cg=h('div',{className:'az-grid'});CDR_DOMINIOS.forEach((t,i)=>cg.append(campo(t,sel('az_c'+(i+1),CDR_NIVEIS))));
  const sugEl=hint('');
  box.append(lab('Escala CDR — escolha a coluna de cada domínio (sai marcada no formulário) *'),cg,
    h('div',{className:'az-grid'},campo('CDR final (escore categórico)',sel('az_cdr',CDR_NIVEIS)),campo('Data do CDR',h('input',{name:'az_cdata',type:'date'}))),sugEl);
  // relatório
  const crit=sel('az_crit',Object.entries(ALZ_CRIT).map(([k,c])=>[k,c.t]));const critEl=hint('');
  box.append(lab('Relatório — critério de inclusão'),crit,critEl,
    h('div',{className:'az-decl'},ck('az_niaaa','Atende diagnóstico de Doença de Alzheimer provável (critérios NIA-AA e ABN)'),ck('az_semexcl','Declaro que o paciente foi avaliado e não apresenta critérios de exclusão do PCDT')),
    hint('Datas do MEEM e do CDR em branco = data da solicitação. As duas declarações nunca vêm marcadas. Medicamentos e CID do relatório vêm do LME.'));
  const manual=n=>!!q(n).dataset.manual;
  function atualizar(){const vals=[1,2,3,4,5,6].map(i=>q('az_c'+i).value);const sug=cdrGlobal(vals);
    if(sug!=null&&!manual('az_cdr'))q('az_cdr').value=String(sug);
    sugEl.textContent=sug!=null?'CDR calculado pelos domínios: '+cdrTxt(sug)+(q('az_cdr').value!==''&&+q('az_cdr').value!==sug?' — o final escolhido é diferente':''):'Escolha os 6 domínios para o app calcular o CDR final.';
    const meds=alzMeds(o.meds?o.meds():[]);const s=criterioAlz(meds,q('az_cdr').value);if(!manual('az_crit'))q('az_crit').value=s;
    const c=q('az_crit').value,f=faixaMEEM(c,q('az_esc').value),m=q('az_meem').value;
    critEl.textContent=!c?(q('az_cdr').value!==''&&meds.length?'Nenhum critério do PCDT para '+meds.join(' + ')+' com CDR '+cdrTxt(q('az_cdr').value)+'.':''):
      (f?'MEEM exigido: '+f[0]+' a '+f[1]+(m!==''?(+m>=f[0]&&+m<=f[1]?' ✓':' — o MEEM '+m+' está fora da faixa'):''):'Informe a escolaridade para conferir a faixa do MEEM.')+(s&&c!==s?' (sugerido: '+ALZ_CRIT[s].t+')':'');}
  F.addEventListener('input',e=>{const n=e.target.name||'';if(!/^az_/.test(n))return;
    if(/^az_m\d+$/.test(n)){const its=MEEM_ITENS.map((x,i)=>q('az_m'+(i+1)).value.trim());if(its.some(Boolean))tot.value=String(its.reduce((a,v)=>a+(+v||0),0));}
    if(n==='az_cdr'||n==='az_crit')e.target.dataset.manual='1';atualizar();});
  F.addEventListener('change',e=>{const n=e.target.name||'';if(n==='az_cdr'||n==='az_crit'){if(e.target.value==='')delete e.target.dataset.manual;else e.target.dataset.manual='1';}if(/^az_/.test(n))atualizar();});
  atualizar();return {atualizar};}

// ---- CRIE: Formulário de Solicitação de Imunobiológicos Especiais (SESA-PR, 2026) ----
// Sai preenchido: unidade/CNES e médico/CRM (do card), paciente, raça/cor e endereço (do prontuário), doença de base,
// medicamentos, situações especiais, vacinas e data. Telefone, registro vacinal/observações e assinatura ficam EM BRANCO.
const CRIE_VACINAS=[['hib','Hib'],['menc','Meningocócica C'],['vip','Pólio inativada (VIP)'],['hepa','Hepatite A'],['acwy','Meningocócica ACWY'],['dtpa','Tríplice acelular (dTpa)'],
  ['hepb','Hepatite B'],['pn13','Pneumocócica 13'],['vtv','Tríplice viral (VTV)'],['hexa','Hexavalente'],['pn20','Pneumocócica 20'],['vari','Varicela']];
// condição → vacinas SUGERIDAS (o médico confere). 'p' = doses da VPC20 pela idade; 't' = esquema do TCTH
// (VPC20: Nota Técnica 45/2026-CGICI/DPNI/SVSA/MS; demais: Manual dos CRIE)
const CRIE_CONDICOES=[
  {t:'Diabetes mellitus',cid:'E11.9',v:{pn20:'p'}},{t:'DPOC / pneumopatia crônica',cid:'J44.9',v:{pn20:'p'}},
  {t:'Asma persistente moderada ou grave',cid:'J45.9',v:{pn20:'p'}},{t:'Cardiopatia crônica',cid:'I50.9',v:{pn20:'p'}},
  {t:'Doença renal crônica',cid:'N18.9',v:{pn20:'p',hepb:4}},{t:'Hepatopatia crônica',cid:'K74.6',v:{pn20:'p',hepa:2}},
  {t:'Doença neurológica crônica incapacitante',cid:'',v:{pn20:'p'}},{t:'HIV/aids',cid:'B24',v:{pn20:'p',hepa:2,acwy:2}},
  {t:'Neoplasia em tratamento',cid:'C80.9',v:{pn20:'p'}},{t:'Imunodepressão por medicamento',cid:'D84.8',v:{pn20:'p'}},
  {t:'Asplenia anatômica ou funcional',cid:'D73.0',v:{pn20:'p',acwy:2,hib:1}},{t:'Transplante de órgão sólido',cid:'Z94.9',v:{pn20:'p',hepa:2}},
  {t:'Transplante de medula óssea (TCTH)',cid:'Z94.8',v:{pn20:'t'}},{t:'Síndrome de Down',cid:'Q90.9',v:{pn20:'p'}},
  {t:'Fibrose cística',cid:'E84.9',v:{pn20:'p',hepa:2}},{t:'Implante coclear',cid:'Z96.2',v:{pn20:'p'}},
  {t:'Fístula liquórica / DVP',cid:'G96.0',v:{pn20:'p'}},{t:'Imunodeficiência primária',cid:'D84.9',v:{pn20:'p'}},
  {t:'Prematuridade',cid:'P07.3',v:{pn20:'p'}}];
const linhaCondicao=c=>c.t+(c.cid?' — CID '+c.cid:'');
// idade em meses na data da solicitação (nascimento dd/mm/aaaa)
function mesesDeIdade(nasc,dataISO){const m=String(nasc||'').match(/(\d{2})\/(\d{2})\/(\d{4})/);if(!m)return null;const r=dataISO?new Date(dataISO+'T00:00:00'):new Date();
  let n=(r.getFullYear()-(+m[3]))*12+(r.getMonth()+1-(+m[2]));if(r.getDate()<+m[1])n--;return n>=0?n:null;}
const idadeTexto=me=>me==null?'':me<24?me+(me===1?' mês':' meses'):Math.floor(me/12)+' anos';
// VPC20 (NT 45/2026): 2–6 m 3 doses + reforço; 7–11 m 2 + reforço; 12–59 m 2 doses; 5 anos ou mais dose única; TCTH (a partir de 12 m) 3 doses
function dosesVPC20(me,tcth){if(me==null)return tcth?3:1;if(me<2)return '';if(tcth&&me>=12)return 3;return me<=6?4:me<=11?3:me<60?2:1;}
function sugestoesCrie(texto,meses){const t=String(texto||'').toLowerCase(),s={};
  CRIE_CONDICOES.forEach(c=>{if(!t.includes(c.t.toLowerCase()))return;Object.entries(c.v).forEach(([k,d])=>{const n=d==='p'?dosesVPC20(meses):d==='t'?dosesVPC20(meses,true):d;
    if(!(k in s)||(+n||0)>(+s[k]||0))s[k]=n;});});return s;}
// endereço do cadastro: "RUA X, 100 - 85900000, BAIRRO / CIDADE - PR"
function parseEndereco(s){const e={};s=String(s||'').replace(/\s+/g,' ').trim();if(!s)return e;let esq=s;
  const m=s.match(/^(.*)\/\s*([^\/]*?)\s*-\s*([A-Za-z]{2})\s*$/);if(m){esq=m[1].trim();e.mun=m[2].trim();e.uf=m[3].toUpperCase();}
  const c=esq.match(/\b(\d{5})-?(\d{3})\b/);if(c){e.cep=c[1]+'-'+c[2];esq=esq.slice(0,c.index)+esq.slice(c.index+c[0].length);}
  const p=esq.split(',').map(x=>x.replace(/^[\s\-–]+|[\s\-–]+$/g,'')).filter(Boolean);
  if(p.length){e.rua=p[0];const r=p.slice(1);
    if(r.length&&/^(\d+[A-Za-z]?|S\/?N)\b/i.test(r[0]))e.num=r.shift();if(r.length)e.bairro=r[r.length-1];}
  return e;}
// complemento: "RG: <tab>Complemento:" com os valores na(s) linha(s) seguinte(s), na mesma coluna
function complementoDe(t){const R=String(t||'').split(/\r?\n/);
  for(let i=0;i<R.length;i++){if(!/Complemento\s*:/i.test(R[i]))continue;
    const so=R[i].match(/^\s*Complemento\s*:\s*(.*)$/i);if(so&&so[1].trim())return so[1].trim();
    const col=R[i].split('\t').findIndex(c=>/Complemento\s*:/i.test(c));const bl=[];
    for(let j=i+1;j<R.length&&j<=i+3;j++){if(/\S.*:\s*$/.test(R[j]))break;bl.push(R[j]);}
    const txt=bl.join('\n');if(txt.includes('\t'))return (txt.split('\t').slice(Math.max(col,1)).join(' ')).replace(/\s+/g,' ').trim();
    if(col<=0)return (bl.find(x=>x.trim())||'').trim();return (bl.filter(x=>x.trim())[col]||'').trim();}
  return '';}
function racaCrie(r){r=norm(r);return /PRET|NEGR/.test(r)?'negro':/BRANC/.test(r)?'branco':/PARD/.test(r)?'pardo':/INDIG/.test(r)?'indio':'';}
// campos da ficha CRIE que vêm do prontuário (telefone NÃO entra)
function camposCrieDe(d){const e=d.endereco||{};const cpf=String(d.cpf||'');const out={cr_nasc:d.nasc||'',cr_sexo:/FEM/.test(d.sexo||'')?'F':(d.sexo?'M':''),cr_raca:racaCrie(d.raca),
    cr_cpf:cpf.length===11?cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4'):''};
  if(e.rua)Object.assign(out,{cr_end:e.rua,cr_num:e.num||'',cr_compl:d.complemento||'',cr_bairro:e.bairro||'',cr_mun:e.mun||'',cr_uf:e.uf||'',cr_cep:e.cep||''});
  return out;}
// coordenadas medidas no formulário (b = linha de base a partir do topo; página A4 595 x 842)
const CR={arquivo:'ter/crie.pdf',H:842,sexo:{M:80.42,F:147.02},raca:{negro:330.27,branco:380.27,pardo:434.52,indio:484.12},
  sn:{cr_dial:[508.6,198.97,230.22],cr_fila:[508.6,474.82,506.07],cr_qt:[525.9,228.47,262.32],cr_alta:[525.9,476.22,507.47]},
  vac:{hib:[578.5,124.57,140.9,161.6],menc:[578.5,305.57,316.6,337.3],vip:[578.5,484.07,500.4,521.1],
    hepa:[599.8,122.57,138.9,159.5],acwy:[599.8,303.07,314,334.8],dtpa:[599.8,485.37,501.7,522.4],
    hepb:[621.2,122.57,138.9,159.5],pn13:[621.2,302.87,316.6,337.3],vtv:[621.2,485.87,502.2,522.9],
    hexa:[642.4,122.77,139.1,159.8],pn20:[642.4,302.87,316.6,337.3],vari:[642.4,486.37,502.7,523.4]},
  // caixas de texto: a 1ª linha começa ao lado do rótulo, as outras na largura toda
  doenca:{x0:225,w0:327,x:48,w:504,b0:374.5,bmax:430.5},meds:{x0:248,w0:304,x:48,w:504,b0:442.9,bmax:477.6}};
function quebraLinhas(texto,font,s,w0,w){const out=[];for(const para of String(texto||'').split(/\n/)){let line='';
    for(const word of para.split(/\s+/)){if(!word)continue;const t=line?line+' '+word:word;if(font.widthOfTextAtSize(t,s)<=(out.length?w:w0))line=t;else{if(line)out.push(line);line=word;}}
    if(line)out.push(line);}return out;}
function medidaCaixaCrie(texto,qual,font){font=font||fonteMedida();const c=CR[qual];const t0=String(texto||'').trim();if(!t0)return {s:9,cabe:true,linhas:[],lead:10.8};
  if(!font)return {s:9,cabe:t0.length<=(qual==='doenca'?420:300),linhas:[],lead:10.8};const t=safe(font,t0);
  for(let s=9;s>=6;s-=.25){const l=quebraLinhas(t,font,s,c.w0,c.w),lead=s*1.18;if(c.b0+(l.length-1)*lead<=c.bmax)return {s,cabe:true,linhas:l,lead};}
  const l=quebraLinhas(t,font,6,c.w0,c.w),lead=6*1.18;return {s:6,cabe:false,linhas:l.slice(0,Math.floor((c.bmax-c.b0)/lead)+1),lead};}
function avisoCrie(texto,qual){const n=String(texto||'').length;if(!n)return {t:'',over:false};const m=medidaCaixaCrie(texto,qual);
  return {t:n+' caracteres · '+(!m.cabe?'NÃO CABE no quadro — encurte o texto (o final sairia cortado)':m.s>=8?'cabe bem no quadro ✓':'cabe, com letra reduzida ('+String(m.s).replace('.',',')+' pt)'),over:!m.cabe};}
const dataBR=iso=>{const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?m[3]+'/'+m[2]+'/'+m[1]:'';};
async function pdfCrie(D){
  const val=k=>vD(D,k);const {PDFDocument,StandardFonts,rgb}=PDFLib;
  const doc=await PDFDocument.load(await base(CR.arquivo));const pg=doc.getPage(0);
  const font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const E=escritor(doc,font,rgb(0,0,.35),!!D.editavel);const Y=b=>CR.H-b;
  const T=(t,x,b,w,s=10)=>E.texto(pg,t,x,Y(b),w,s);
  const X=(cx,b)=>E.texto(pg,'X',cx-3,Y(b),7,9,{font:bold,fixo:1});
  const C=(t,a,z,b,s=9)=>{t=String(t||'').trim();if(!t)return;const sz=fit(font,t,s,z-a-1);const w=font.widthOfTextAtSize(t,sz);E.texto(pg,t,a+(z-a-w)/2,Y(b)+1.2,w+1,sz,{fixo:1});};
  T(val('estab'),162,154.9,203);T(val('cnes'),403,154.9,148);
  T(val('medico'),96,188.1,270);if(val('crm'))T('CRM '+val('crm')+(val('ufcrm')?'-'+val('ufcrm').toUpperCase():''),447,188.1,105);
  T(val('nome'),130,221.5,420);
  const nasc=val('cr_nasc')||val('nasc');T(nasc,138,238.8,178);
  const me=mesesDeIdade(nasc,val('data'));T(me!=null?idadeTexto(me):(val('idade')?val('idade')+' anos':''),373,238.8,178);
  const sx=val('cr_sexo')||val('sexo');if(CR.sexo[sx])X(CR.sexo[sx],256);
  if(CR.raca[val('cr_raca')])X(CR.raca[val('cr_raca')],256);
  T(soDig(val('cnspac')),191,273.4,175);T(val('cr_cpf'),398,273.4,153);
  T(/n[aã]o informad/i.test(val('mae'))?'':val('mae'),112,290.7,438);
  T(val('cr_end'),93,308,352);T(val('cr_num'),466,308,86);
  T(val('cr_compl'),111,325.4,206);T(val('cr_bairro'),352,325.4,200);
  T(val('cr_mun'),91,342.7,141);T(val('cr_uf').toUpperCase(),255,342.7,20);T(val('cr_cep'),304,342.7,100);
  // telefone: SEMPRE em branco
  ['doenca','meds'].forEach(q=>{const c=CR[q],m=medidaCaixaCrie(val('cr_'+q),q,font);
    m.linhas.forEach((l,i)=>E.texto(pg,l,i?c.x:c.x0,Y(c.b0+i*m.lead),i?c.w:c.w0,m.s,{fixo:1}));});
  C(val('cr_ig'),214.9,287.5,491.2);C(val('cr_pn'),376,443.4,491.2);
  Object.entries(CR.sn).forEach(([k,[b,s,n]])=>{const v=val(k);if(v==='s')X(s,b);else if(v==='n')X(n,b);});
  C(val('cr_fimtrat'),372.5,403.6,525.9);
  if(val('cr_tmo')==='1')X(116.67,543.2);
  const td=val('cr_tmodata').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);if(td)[[212.3,227.9],[230.4,246],[248.6,264.2]].forEach(([a,z],i)=>C(td[i+1],a,z,543.2,8));
  if(val('cr_solido')==='1')X(285.47,543.2);C(val('cr_solidoqual'),395.7,530.5,543.2);
  CRIE_VACINAS.forEach(([id])=>{const [b,cx,a,z]=CR.vac[id];if(val('vc_'+id)==='1')X(cx,b);C(val('vd_'+id),a,z,b);});
  T(dataBR(val('data')),132,795.7,100);
  E.fim();return await doc.save();}
function conferenciaCrie(D){const val=k=>vD(D,k),av=[];
  if(!val('estab')||!val('cnes'))av.push('Falta a unidade de saúde/CNES (card "Médico e estabelecimento")');
  if(!val('medico'))av.push('Falta o médico solicitante (card "Médico e estabelecimento")');
  if(!val('nome'))av.push('Falta o nome do paciente');
  const nasc=val('cr_nasc')||val('nasc');if(!nasc)av.push('Falta a data de nascimento');else if(mesesDeIdade(nasc,val('data'))==null)av.push('Data de nascimento inválida: '+nasc);
  if(!val('mae'))av.push('Falta o nome da mãe');
  if(val('cnspac')&&!cnsValido(val('cnspac')))av.push('CNS do paciente parece inválido (dígito verificador): '+val('cnspac'));
  if(val('cr_cpf')&&!cpfValido(val('cr_cpf')))av.push('CPF do paciente parece inválido: '+val('cr_cpf'));
  if(!val('cnspac')&&!val('cr_cpf'))av.push('Falta o CNS ou o CPF do paciente');
  if(!val('cr_end'))av.push('Falta o endereço do paciente');
  if(!val('cr_doenca'))av.push('Falta a doença de base com CID');
  else{if(!/\b[A-Z]\d{2}(\.\d)?\b/.test(val('cr_doenca').toUpperCase()))av.push('Doença de base sem CID');
    if(!medidaCaixaCrie(val('cr_doenca'),'doenca').cabe)av.push('Doença de base longa demais: não cabe no quadro e o final sairia cortado. Encurte o texto.');}
  if(val('cr_meds')&&!medidaCaixaCrie(val('cr_meds'),'meds').cabe)av.push('Medicamentos de uso contínuo: texto longo demais para o quadro. Encurte.');
  const marc=CRIE_VACINAS.filter(([id])=>val('vc_'+id)==='1');
  if(!marc.length)av.push('Nenhum imunobiológico marcado');
  marc.forEach(([id,n])=>{if(!val('vd_'+id))av.push(n+': falta o número de doses');});
  CRIE_VACINAS.forEach(([id,n])=>{if(val('vd_'+id)&&val('vc_'+id)!=='1')av.push(n+': doses preenchidas, mas a vacina não está marcada');});
  if(val('vc_pn13')==='1')av.push('Pneumocócica 13: nos CRIE a VPC13 está sendo substituída pela VPC20 (NT 45/2026) — confira');
  const me=mesesDeIdade(nasc,val('data'));if(me!=null&&me>=85*12&&val('vc_pn20')==='1')av.push('Paciente com 85 anos ou mais: a VPC20 é aplicada na sala de vacina sem prescrição (NT conjunta 310/2026) — a ficha pode não ser necessária só para ela');
  if(val('cr_tmo')==='1'&&!val('cr_tmodata'))av.push('Transplante de medula/CAR-T marcado sem a data');
  if(val('cr_solido')==='1'&&!val('cr_solidoqual'))av.push('Transplante de órgão sólido marcado sem dizer qual');
  if(val('data')){const hoje=new Date();hoje.setHours(0,0,0,0);const dd=new Date(val('data')+'T00:00:00');if(dd>hoje)av.push('Data no futuro');else if((hoje-dd)/864e5>30)av.push('Data com mais de 30 dias');}
  return av;}
// monta o cartão da ficha CRIE (o mesmo nos dois modos). o: {classico, chip(txt,on,fn), lbl, hint, cnt, boxPac, idade()}
function montarCartaoCrie(box,o){o=o||{};const F=box.closest('form');const q=n=>F.querySelector('[name="'+n+'"]');
  const h=(tag,props,...f)=>{const e=document.createElement(tag);Object.assign(e,props||{});e.append(...f);return e;};
  const lab=t=>h('label',{className:o.lbl||''},t);const inp=(name,extra)=>h('input',Object.assign({name},extra||{}));
  const sel=(name,ops)=>{const s=h('select',{name});ops.forEach(([v,t])=>s.append(h('option',{value:v},t)));return s;};
  const campo=(rot,el,cls)=>h('div',{className:'cr-c'+(cls?' '+cls:'')},lab(rot),el);
  const sn=name=>sel(name,[['','—'],['s','sim'],['n','não']]);
  const g=h('div',{className:'cr-grid'});
  if(o.classico)g.append(campo('Data de nascimento',inp('cr_nasc',{placeholder:'dd/mm/aaaa',maxLength:10})),campo('Sexo',sel('cr_sexo',[['','—'],['F','Feminino'],['M','Masculino']])));
  g.append(campo('Raça/cor',sel('cr_raca',[['','— em branco —'],['negro','Negro'],['branco','Branco'],['pardo','Pardo'],['indio','Índio']])),campo('CPF',inp('cr_cpf',{inputMode:'numeric'})),
    campo('Endereço (rua)',inp('cr_end'),'cr-2'),campo('Nº',inp('cr_num')),campo('Complemento',inp('cr_compl')),campo('Bairro',inp('cr_bairro')),
    campo('Município',inp('cr_mun')),campo('UF',inp('cr_uf',{maxLength:2})),campo('CEP',inp('cr_cep',{inputMode:'numeric',maxLength:9})));
  (o.boxPac||box).append(h('div',{className:(o.hint||'hint')+' cr-tit'},'Dados para a ficha CRIE — raça/cor e endereço vêm do prontuário; o telefone fica em branco.'),g);
  const chips=h('div',{className:'chips cr-chips'});const doenca=h('textarea',{name:'cr_doenca',rows:3});const cntD=h('div',{className:o.cnt||'cnt'});
  const meds=h('textarea',{name:'cr_meds',rows:2,placeholder:'ex.: Metformina 850 mg 2x/dia; Losartana 50 mg 1x/dia'});const cntM=h('div',{className:o.cnt||'cnt'});
  box.append(lab('Doença de base com CID * — toque para incluir (as vacinas sugeridas são marcadas abaixo):'),chips,doenca,cntD,lab('Medicamentos de uso contínuo e dosagens'),meds,cntM);
  const det=h('details',{className:'cr-det'},h('summary',{className:o.hint||'hint'},'Situações especiais (prematuridade, diálise, câncer, transplante)'));
  const g2=h('div',{className:'cr-grid'});
  g2.append(campo('Prematuro: idade gestacional',inp('cr_ig',{placeholder:'ex.: 32 semanas'})),campo('Peso ao nascer',inp('cr_pn',{placeholder:'ex.: 1.800 g'})),
    campo('Hemodiálise/diálise?',sn('cr_dial')),campo('Fila de transplante?',sn('cr_fila')),campo('Quimio/radioterapia?',sn('cr_qt')),campo('Fim do tratamento',inp('cr_fimtrat',{placeholder:'mm/aaaa'})),
    campo('Alta médica?',sn('cr_alta')));
  const ck=(name,t)=>{const c=h('input',{type:'checkbox',name});c.style.cssText='width:auto;min-height:0';return h('label',{className:'cr-ck'},c,' '+t);};
  g2.append(h('div',{className:'cr-c'},ck('cr_tmo','TMO / CAR-T'),inp('cr_tmodata',{placeholder:'data dd/mm/aaaa',maxLength:10})),h('div',{className:'cr-c cr-2'},ck('cr_solido','Órgão sólido — qual?'),inp('cr_solidoqual')));
  det.append(g2);box.append(det);
  const vg=h('div',{className:'cr-vacs'});
  CRIE_VACINAS.forEach(([id,n])=>{const c=h('input',{type:'checkbox',name:'vc_'+id});c.style.cssText='width:auto;min-height:0';const d=h('input',{name:'vd_'+id,inputMode:'numeric',maxLength:2,placeholder:'doses'});
    c.addEventListener('change',()=>{c.dataset.manual='1';if(!c.checked){d.value='';d.dispatchEvent(new Event('input',{bubbles:true}));}else if(!d.value){const s=sugestoesCrie(doenca.value,meses());if(s[id])d.value=s[id];}});d.addEventListener('input',()=>{d.dataset.manual='1';});
    vg.append(h('div',{className:'cr-vac'},h('label',{className:'cr-ck'},c,' '+n),d));});
  box.append(lab('Imunobiológicos solicitados * — sugestões pela doença e pela idade; confira antes de gerar'),vg,
    h('div',{className:o.hint||'hint'},'Pneumocócica 20 conforme a NT 45/2026 do Ministério da Saúde (substitui VPC13/VPP23); demais conforme o Manual dos CRIE. O quadro de registro vacinal/observações e a assinatura ficam em branco.'));
  function meses(){const m=mesesDeIdade((q('cr_nasc')||{}).value||(q('nasc')||{}).value,(q('data')||{}).value);if(m!=null)return m;const a=parseInt(o.idade?o.idade():(q('idade')||{}).value,10);return a>=0?a*12:null;}
  function sugerir(){const s=sugestoesCrie(doenca.value,meses());
    CRIE_VACINAS.forEach(([id])=>{const c=q('vc_'+id),d=q('vd_'+id);if(c.dataset.manual||d.dataset.manual)return;c.checked=id in s;d.value=id in s?String(s[id]):'';});}
  function pintar(){chips.textContent='';const t=doenca.value.toLowerCase();
    CRIE_CONDICOES.forEach(c=>chips.append(o.chip(c.t+(c.cid?' · '+c.cid:''),t.includes(c.t.toLowerCase()),()=>alternar(c))));
    [['cr_doenca',cntD,'doenca'],['cr_meds',cntM,'meds']].forEach(([n,el,k])=>{const a=avisoCrie(q(n).value,k);el.textContent=a.t;el.classList.toggle('over',a.over);el.style.color=a.over?'#b3261e':'';});
    if(['cr_ig','cr_pn','cr_dial','cr_fila','cr_qt','cr_fimtrat','cr_alta','cr_tmodata','cr_solidoqual'].some(n=>q(n).value)||q('cr_tmo').checked||q('cr_solido').checked)det.open=true;}
  function alternar(c){const ls=doenca.value.split('\n').filter(l=>l.trim());const k=c.t.toLowerCase();const tem=ls.some(l=>l.toLowerCase().includes(k));
    doenca.value=(tem?ls.filter(l=>!l.toLowerCase().includes(k)):ls.concat(linhaCondicao(c))).join('\n');
    if(c.cid==='Z94.8'&&!q('cr_tmo').dataset.manual)q('cr_tmo').checked=!tem;if(c.cid==='Z94.9'&&!q('cr_solido').dataset.manual)q('cr_solido').checked=!tem;
    doenca.dispatchEvent(new Event('input',{bubbles:true}));}
  ['cr_tmo','cr_solido'].forEach(n=>q(n).addEventListener('change',()=>{q(n).dataset.manual='1';}));
  F.addEventListener('input',e=>{const n=e.target.name||'';if(n==='cr_doenca'){sugerir();pintar();}else if(['cr_nasc','nasc','idade','data'].includes(n))sugerir();else if(/^cr_/.test(n))pintar();});
  F.addEventListener('change',e=>{if(/^cr_/.test(e.target.name||''))pintar();});
  pintar();return {pintar,sugerir};}

// ---- Validação de CNS e CPF (dígitos verificadores) ----
function cnsValido(v){const d=soDig(v);if(d.length!==15||!/^[1-2789]/.test(d))return false;let s=0;for(let i=0;i<15;i++)s+=(+d[i])*(15-i);return s%11===0;}
function cpfValido(v){const d=soDig(v);if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
  const dv=n=>{let s=0;for(let i=0;i<n;i++)s+=(+d[i])*(n+1-i);const r=(s*10)%11;return r===10?0:r;};return dv(9)===+d[9]&&dv(10)===+d[10];}

// ---- Conferência final (só alerta; não impede gerar) ----
// Devolve a lista de avisos sobre o que a farmácia costuma barrar.
function conferenciaDe(D){
  if(D.modelo==='fralda')return conferenciaFralda(D);
  if(D.modelo==='crie')return conferenciaCrie(D);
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
  conferenciaAlz(D).forEach(t=>av.push(t));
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
  D=Object.assign({},D);if(D.modelo==='fralda')return await pdfFralda(D);const erroMed=conferirMedico(D);if(erroMed)throw new Error(erroMed);if(D.modelo==='crie')return await pdfCrie(D);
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
  for(const k of (D.relatorios||[])){if(k==='dm2')await paginaRelDM2(doc,E,font,bold,D);if(k==='alz')await paginaRelAlz(doc,E,font,bold,D);if(k==='meem')await paginaMEEM(doc,E,font,bold,D);if(k==='cdr')await paginaCDR(doc,E,font,bold,D);}
  if(D.incluirChecklist)await paginaChecklist(doc,font,bold,D);
  E.fim();
  return await doc.save();
}

// Nome padronizado: "LME - Medicamento - Paciente - DD-MM-AAAA.pdf"
function nomeArquivoDe(D,prefixo){
  const val=k=>vD(D,k);
  // sem acentos: alguns navegadores descartam o nome do arquivo quando ele tem acento
  const limpa=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\\/:*?"<>|]/g,'').replace(/\s+/g,' ').trim();
  if(D.modelo==='fralda')prefixo='Fraldas';if(D.modelo==='crie')prefixo='CRIE';
  const med=(D.modelo==='fralda'||D.modelo==='crie')?'':limpa((val('med1')||'').split('(')[0])||'medicamento';
  const d=val('data');const dt=d?d.split('-').reverse().join('-'):'';
  return [prefixo,med,limpa(val('nome'))||'paciente',dt].filter(Boolean).join(' - ')+'.pdf';
}

