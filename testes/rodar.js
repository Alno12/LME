// =====================================================================================
// Testes automáticos do Preenchedor de LME (rodam no GitHub a cada mudança e localmente).
// Uso: node testes/rodar.js       (precisa de: npm i playwright && npx playwright install chromium; pdftotext)
// Usa só pacientes FICTÍCIOS (testes/fixtures). Sai com código 1 se alguma verificação falhar.
// =====================================================================================
const http=require('http'),fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const {chromium}=require('playwright');
const RAIZ=path.join(__dirname,'..'),PORTA=8799,BASE=`http://localhost:${PORTA}/`;
const TIPOS={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.pdf':'application/pdf','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
const fixture=n=>fs.readFileSync(path.join(__dirname,'fixtures',n),'utf8');
const MED_ALNO={cnes:'7826117',estab:'USF Jardim Zeballos',medico:'ALNO POIARES VIEIRA',cnsmed:'704107127001673',crm:'49410',ufcrm:'PR',cidade:'Guaíra - PR'};
const MED_PAT={cnes:'2783576',estab:'USF Vila Alta',medico:'PATRICIA RODRIGUES MELO',cnsmed:'700505194792654',crm:'49411',ufcrm:'PR',cidade:'Guaíra - PR'};
let falhas=0,ok=0;
function confere(cond,nome,detalhe){if(cond){ok++;console.log('  ✓',nome);}else{falhas++;console.log('  ✗',nome,detalhe!==undefined?'→ '+JSON.stringify(detalhe):'');}}
function textoPDF(buf){const f=path.join(require('os').tmpdir(),'lme-teste-'+Date.now()+Math.random()+'.pdf');fs.writeFileSync(f,buf);try{return execFileSync('pdftotext',['-layout',f,'-']).toString();}finally{fs.unlinkSync(f);}}

const servidor=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u.endsWith('/'))u+='index.html';const f=path.join(RAIZ,u);
  if(!f.startsWith(RAIZ)||!fs.existsSync(f)){r.writeHead(404);return r.end();}r.writeHead(200,{'Content-Type':TIPOS[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});

(async()=>{await new Promise(r=>servidor.listen(PORTA,r));const b=await chromium.launch();
try{
  async function pagina(url,med,extra={}){const p=await b.newPage({acceptDownloads:true});const erros=[];p.on('pageerror',e=>erros.push(e.message));p.on('dialog',d=>d.accept());
    await p.goto(BASE+url);await p.evaluate(([m,x])=>{localStorage.clear();if(typeof VERSAO!=='undefined')localStorage.setItem('lme-versao-vista',VERSAO);if(m)localStorage.setItem('lme-medico',JSON.stringify(m));Object.entries(x).forEach(([k,v])=>localStorage.setItem(k,v));},[med,extra]);
    await p.reload();await p.waitForTimeout(400);p._erros=erros;return p;}
  // PDF gerado direto pelo núcleo (sem clicar)
  const pdfDe=(p,D)=>p.evaluate(async D=>Array.from(await gerarPDF(D)),D).then(a=>Buffer.from(a));

  console.log('\n1. Leitura do prontuário (modo clássico, 4 formatos de colagem)');
  for(const [fx,esp] of [['medico_at.txt',{nome:'ANA TESTE DA SILVA',mae:'BEATRIZ TESTE DA SILVA',peso:'67',altura:'156'}],['enfermagem_at.txt',{nome:'JOAO FICTICIO PEREIRA',peso:'107',altura:'157'}],['so_agendada.txt',{nome:'PEDRO EXEMPLO SOUZA',peso:'81',altura:'160'}]]){
    const base=fixture(fx);
    for(const [fmt,t] of Object.entries({original:base,espacos:base.replace(/\t/g,' '),linhas:base.replace(/\t+/g,'\n')})){
      const p=await pagina('index.html',MED_PAT);await p.fill('#cola',t);await p.click('#btnCola');
      const v={};for(const k of ['nome','mae','peso','altura','medico','cnsmed','crm','tel1'])v[k]=await p.inputValue(`[name=${k}]`);
      const okc=Object.entries(esp).every(([k,x])=>v[k]===x);
      confere(okc,`${fx} (${fmt}): paciente, peso e altura`,v);
      confere(v.medico==='PATRICIA RODRIGUES MELO'&&v.cnsmed==='700505194792654'&&v.crm==='49411',`${fx} (${fmt}): médico continua o do card (não vem do prontuário)`,v);
      confere(v.tel1==='',`${fx} (${fmt}): telefone não é preenchido`,v.tel1);
      await p.close();}}

  console.log('\n2. Núcleo: CIDs, TERs, validações e médico amarrado');
  {const p=await pagina('index.html',MED_ALNO);
    const r=await p.evaluate(()=>{const meds={'Dapagliflozina 10 mg (comprimido)':'E11.9','Atorvastatina 20 mg (comprimido)':'E78.0','Clopidogrel 75 mg (comprimido)':'I21.0','Ciprofibrato 100 mg (comprimido)':'E78.1',
        'Fenofibrato 200 mg (cápsula)':'E78.1','Mesalazina 500 mg (comprimido)':'K51.0','Codeína 30 mg (comprimido)':'R52.1','Oxibutinina 5mg (comprimido)':'N39.4','Formoterol 6mcg + Budesonida 200 mcg (cápsula inalante)':'J45.0','Gabapentina 400 mg (cápsula)':'G40.0'};
      return Object.entries(meds).map(([m,c])=>({m,c,tem:protocolosDe([m],'').cids.has(c)}));});
    r.forEach(x=>confere(x.tem,`CID ${x.c} aceito para ${x.m}`));
    const ters=await p.evaluate(()=>({dapa:tersDe(['Dapagliflozina 10 mg (comprimido)'],'E11.9','ceaf'),ator:tersDe(['Atorvastatina 20 mg (comprimido)'],'E78.0','ceaf'),clop:tersDe(['Clopidogrel 75 mg (comprimido)'],'I21.0','ceaf'),
      asma:tersDe(['Formoterol 6mcg + Budesonida 200 mcg (cápsula inalante)'],'J45.0','ceaf'),epi:tersDe(['Gabapentina 400 mg (cápsula)'],'G40.0','ceaf'),alz:tersDe(['Donepezila 10 mg (comprimido)'],'G30.0','ceaf'),
      oxi:tersDe(['Oxibutinina 5mg (comprimido)'],'N39.4','ceaf'),prs:tersDe(['Codeína 30 mg (comprimido)'],'R52.1','prsdor'),rel:relatoriosDe(['Dapagliflozina 10 mg (comprimido)'],'E11.9','ceaf')}));
    [['dapa','dm2'],['ator','dislipidemia'],['clop','clopidogrel'],['asma','asma'],['epi','epilepsia'],['alz','alzheimer'],['oxi','oxibutinina'],['prs','prsdor'],['rel','dm2']].forEach(([k,e])=>confere((ters[k]||[]).includes(e),`TER/relatório "${e}" para ${k}`,ters[k]));
    const v=await p.evaluate(()=>({c1:cnsValido('704107127001673'),c2:cnsValido('704107127001674'),p1:cpfValido('526.018.159-06'),p2:cpfValido('526.018.159-07'),f:fmtCID('m199'),
      ldl:friedewald(238,40,128),tfg:Math.round(tfgCKDEPI(1.0,60,'M'))}));
    confere(v.c1&&!v.c2,'CNS: válido aceito, inválido recusado',v);confere(v.p1&&!v.p2,'CPF: válido aceito, inválido recusado',v);
    confere(v.f==='M19.9','CID formatado (m199 → M19.9)',v.f);confere(v.ldl===172,'LDL por Friedewald',v.ldl);confere(v.tfg===86,'TFG CKD-EPI 2021',v.tfg);
    const m=await p.evaluate(()=>{const a={medico:'Patricia Rodrigues Melo',cnsmed:'704107127001673',crm:'49410',ufcrm:'SP'};const e1=conferirMedico(a);
      const b={medico:'FULANO DE TAL',cnsmed:'704107127001673',crm:'1'};const e2=conferirMedico(b);return {a,e1,e2};});
    confere(!m.e1&&m.a.cnsmed==='700505194792654'&&m.a.crm==='49411'&&m.a.ufcrm==='PR','médico cadastrado sai com os dados do cadastro',m);
    confere(!!m.e2,'CNS de um médico com o nome de outro: bloqueia',m.e2);
    await p.close();}

  console.log('\n3. Geração de PDF: todos os TERs, relatório, Paraná Sem Dor');
  {const p=await pagina('index.html',MED_ALNO);
    const base={nome:'ANA TESTE DA SILVA',mae:'BEATRIZ TESTE',cnspac:'718609139099603',peso:'67',altura:'156',...MED_ALNO,data:'2026-12-01',modelo:'ceaf',checklist:{secoes:[]},anamnese:'Paciente feminina, 76 anos\nlinha 2',trat:'0',incapaz:'0'};
    const ters=await p.evaluate(()=>Object.keys(TERS));
    for(const k of ters){try{const t=textoPDF(await pdfDe(p,{...base,med1:'Atorvastatina 20 mg (comprimido)',cid:'E78.0',ters:[k],modelo:k==='prsdor'?'prsdor':'ceaf'}));
      confere(/ANA TESTE DA SILVA/.test(t)&&/49410/.test(t),`TER ${k}: gera com paciente e CRM`);}catch(e){confere(false,`TER ${k}: gera sem erro`,e.message);}}
    const t=textoPDF(await pdfDe(p,{...base,med1:'Dapagliflozina 10 mg (comprimido)',cid:'E11.9',ters:['dm2'],relatorios:['dm2'],lab_hba1c:'8,1',lab_data:'10/2026',nasc:'10/03/1950'}));
    confere(/RELAT[ÓO]RIO M[ÉE]DICO ESPEC[ÍI]FICO/.test(t)&&/8,1%/.test(t),'relatório DM2 preenchido');
    const pr=textoPDF(await pdfDe(p,{...base,modelo:'prsdor',med1:'Codeína 30 mg (comprimido)',pcid:'R52.1',cidsec1:'M54.5',dor30:'sim',eva:'7',ters:['prsdor']}));
    confere(/M54\.5/.test(pr),'LME do Paraná Sem Dor com CID secundário');
    let erro='';try{await pdfDe(p,{...base,med1:'Atorvastatina 20 mg (comprimido)',medico:'FULANO DE TAL',cnsmed:'704107127001673'});}catch(e){erro=e.message;}
    confere(/não conferem/.test(erro),'PDF bloqueado com nome de um médico e CNS de outro',erro);
    confere(!p._erros.length,'modo clássico sem erros de JavaScript',p._erros);await p.close();}

  console.log('\n4. Os dois modos geram o mesmo PDF');
  {const txt=fixture('medico_at.txt');
    const c=await pagina('index.html',MED_ALNO,{'lme-editavel':'0'});await c.fill('#cola',txt);await c.click('#btnCola');await c.fill('[name=data]','2026-12-01');
    await c.fill('[name=med1]','Atorvastatina 20 mg (comprimido)');await c.fill('[name=q1_1]','30');await c.check('#cidOpts input[value="E78.0"]');
    await c.fill('[name=anamnese]','Paciente feminina, 76 anos, diabética');await c.check('[name=incapaz][value="0"]');await c.check('[name=trat][value="0"]');
    const tc=textoPDF(await c.evaluate(async()=>Array.from(await gerar())).then(a=>Buffer.from(a)));
    const n=await pagina('novo/',MED_ALNO,{'lme-editavel':'0'});await n.fill('#cola',txt);await n.dispatchEvent('#cola','change');await n.click('[data-seg="incapaz"] button[data-v="0"]');
    await n.click('.step[data-ir="2"]');await n.click('#fav button:has-text("Atorvastatina 20")');await n.fill('.qty input','30');await n.click('#cids .cid:has-text("E78.0")');
    await n.evaluate(()=>{const t=document.querySelector('[name=anamnese]');t.value='Paciente feminina, 76 anos, diabética';t.dispatchEvent(new Event('input',{bubbles:true}));});
    await n.click('[data-seg="trat"] button[data-v="0"] >> nth=0');await n.click('.step[data-ir="3"]');await n.fill('[name=data]','2026-12-01');
    const tn=textoPDF(await n.evaluate(async()=>Array.from(await gerarPDF(coletar()))).then(a=>Buffer.from(a)));
    const norm=t=>t.replace(/\s+/g,' ').trim();
    confere(norm(tc)===norm(tn),'texto do PDF idêntico nos dois modos',norm(tc)===norm(tn)?'':{classico:norm(tc).slice(0,200),novo:norm(tn).slice(0,200)});
    confere(!n._erros.length,'modo novo sem erros de JavaScript',n._erros);await c.close();await n.close();}

  console.log('\n5. Conferência e rascunho');
  {const p=await pagina('index.html',MED_ALNO);await p.fill('#cola',fixture('medico_at.txt'));await p.click('#btnCola');
    await p.fill('[name=med1]','Mesalazina 500 mg (comprimido)');await p.fill('[name=q1_1]','60');await p.fill('[name=q1_3]','');await p.fill('[name=docnum]','526.018.159-07');
    const av=await p.evaluate(()=>conferenciaDe(coletar()));
    confere(av.some(x=>/CPF/.test(x))&&av.some(x=>/3º mês/.test(x))&&av.some(x=>/Sem TER/.test(x)),'conferência aponta CPF inválido, mês sem quantidade e TER ausente',av);
    await p.waitForTimeout(1000);await p.reload();await p.waitForTimeout(300);confere(await p.isVisible('#rascunhoBar'),'rascunho oferecido ao reabrir');
    await p.click('#rascRec');confere((await p.inputValue('[name=med1]')).startsWith('Mesalazina'),'rascunho recuperado');await p.close();}
  console.log('\n6. Linhas de medicamento, chips e botões 30/60 (modo clássico)');
  {const p=await pagina('index.html',MED_ALNO);const vis=()=>p.$$eval('#medrows tr',t=>t.filter(x=>x.style.display!=='none').length);
    confere(await vis()===2,'começa com 2 linhas de medicamento');
    for(const c of ['Atorvastatina 40','Clopidogrel 75','Alenia 12/400'])await p.click(`#favMeds .chip:has-text("${c}")`);
    const ms=await p.evaluate(()=>[1,2,3].map(i=>document.forms.f.elements['med'+i].value));
    confere(ms[0].startsWith('Atorvastatina 40')&&ms[1].startsWith('Clopidogrel')&&ms[2].startsWith('Formoterol 12')&&await vis()===3,'chips preenchem as linhas e abrem a 3ª',ms);
    await p.click('#medrows tr:nth-child(1) [data-qt="60"]');const q=await p.evaluate(()=>[1,2,3,4,5,6].map(m=>document.forms.f.elements['q1_'+m].value).join(','));
    confere(q==='60,60,60,60,60,60','botão 60 preenche os 6 meses',q);
    await p.click('#favMeds .chip:has-text("Clopidogrel 75")');const ms2=await p.evaluate(()=>[1,2,3].map(i=>document.forms.f.elements['med'+i].value));
    confere(ms2[1].startsWith('Formoterol 12')&&!ms2[2]&&await vis()===2,'retirar chip sobe as linhas de baixo',ms2);
    await p.click('#maisLinha');confere(await vis()===3,'"+ Adicionar medicamento" mostra mais uma linha');
    await p.click('#novo');confere(await vis()===2,'"Novo paciente" volta a 2 linhas');
    confere(!p._erros.length,'sem erros de JavaScript',p._erros);await p.close();}
  console.log('\n7. Correções da revisão (v1.16.1)');
  {const p=await pagina('index.html',MED_ALNO);const f=n=>`document.forms.f.elements['${n}']`;
    // tela limpa depois de "Novo paciente"
    await p.click('#favMeds .chip:has-text("Mesalazina 500")');await p.click('#favMeds .chip:has-text("Dapagliflozina 10")');await p.check('#cidOpts input[value="E11.9"]');await p.fill('[name=cnspac]','123');
    await p.click('#novo');const sujo=await p.evaluate(()=>({semTer:document.getElementById('terSemModelo').textContent,rel:getComputedStyle(document.getElementById('relDm2Box')).display!=='none',cns:document.forms.f.elements.cnspac.classList.contains('invalido')}));
    confere(!sujo.semTer&&!sujo.rel&&!sujo.cns,'"Novo paciente" tira avisos do paciente anterior (TER, relatório DM2, CNS vermelho)',sujo);
    // anamnese longa demais
    const longa='Paciente com dislipidemia grave. '.repeat(70);
    const av=await p.evaluate(t=>conferenciaDe({anamnese:t,modelo:'ceaf'}),longa);confere(av.some(x=>/Anamnese longa demais/.test(x)),'conferência avisa anamnese que não cabe no campo 11',av);
    const avc=await p.evaluate(()=>conferenciaDe({anamnese:'Paciente feminina, 60 anos, diabética',modelo:'ceaf'}));confere(!avc.some(x=>/Anamnese/.test(x)),'anamnese curta sem aviso',avc);
    await p.fill('[name=anamnese]',longa);confere(/NÃO CABE/.test(await p.textContent('#cntAn')),'contador mostra que a anamnese não cabe');
    // texto longo não invade o campo 12 no PDF impresso
    const D={...await p.evaluate(()=>coletar()),med1:'Atorvastatina 20 mg (comprimido)',nome:'TESTE',anamnese:longa,editavel:'',ters:[],relatorios:[],incluirChecklist:''};
    const pdf=await pdfDe(p,D);fs.writeFileSync(path.join(require('os').tmpdir(),'lme-longa.pdf'),pdf);
    const bb=execFileSync('pdftotext',['-bbox','-f','1','-l','1',path.join(require('os').tmpdir(),'lme-longa.pdf'),'-'],{encoding:'utf8'});
    const ys=[...bb.matchAll(/yMin="([\d.]+)"[^>]*>dislipidemia</g)].map(m=>+m[1]);
    confere(ys.length&&Math.max(...ys)<842-354,'anamnese longa fica dentro do quadro do campo 11',{maiorY:Math.max(...ys)});
    // rascunho guarda mês e LDL ajustados à mão
    await p.click('#novo');await p.click('#favMeds .chip:has-text("Atorvastatina 40")');await p.fill('[name=nome]','X');await p.fill('[name=q1_1]','30');await p.fill('[name=q1_3]','45');
    await p.fill('#lab_ct','200');await p.fill('#lab_hdl','40');await p.fill('#lab_trig','100');await p.fill('#lab_ldl','160');
    await p.waitForTimeout(1000);await p.reload();await p.waitForTimeout(300);await p.click('#rascRec');await p.fill('[name=q1_1]','60');await p.fill('#lab_ct','210');
    const r=[await p.inputValue('[name=q1_3]'),await p.inputValue('#lab_ldl')];confere(r[0]==='45'&&r[1]==='160','rascunho recuperado mantém mês e LDL ajustados à mão',r);
    confere(!p._erros.length,'modo clássico sem erros de JavaScript',p._erros);await p.close();}
  {const n=await pagina('novo/',MED_ALNO);
    await n.evaluate(()=>{$('nome').value='X';$('cid').value='M54.5';});await n.click('.step[data-ir="2"]');await n.click('#fav button:has-text("Codeína 30")');await n.click('#prsSim');await n.click('[data-seg="pcid"] button[data-v="R52.1"]');
    await n.waitForTimeout(1000);await n.reload();await n.waitForTimeout(300);await n.click('#rascRec');await n.evaluate(()=>trocarModelo('ceaf'));
    const c=await n.inputValue('[name=cid]');confere(c==='M54.5','modo novo: CID do CEAF volta certo depois de Paraná Sem Dor + rascunho',c);
    confere(!n._erros.length,'modo novo sem erros de JavaScript',n._erros);await n.close();}
  console.log('\n8. Fraldas descartáveis (Prefeitura de Guaíra)');
  {const c=await pagina('index.html',MED_ALNO);await c.check('[name=modelo][value=fralda]');await c.fill('#cola',fixture('medico_at.txt'));await c.click('#btnCola');
    confere(!(await c.isVisible('#medrows'))&&!(await c.isVisible('[name=incapaz]')),'clássico: some o LME (medicamentos, campo 13) no modo fraldas');
    confere(await c.evaluate(()=>(document.querySelector('[name=fr_faixa]:checked')||{}).value)==='adulto','faixa adulto sugerida pela idade do prontuário');
    await c.click('#frCids .chip:has-text("G82.5")');await c.click('#frTempos .chip:has-text("Uso contínuo")');await c.click('#frFrases .chip:has-text("acamad")');await c.check('[name=fr_tam][value=G]');await c.fill('[name=data]','2026-12-01');
    const Dc=await c.evaluate(()=>coletar());confere(!(await c.evaluate(D=>conferenciaDe(D),Dc)).length,'conferência sem avisos com tudo preenchido',await c.evaluate(D=>conferenciaDe(D),Dc));
    const tc=textoPDF(await pdfDe(c,{...Dc,editavel:''}));
    confere(/USF Jardim Zeballos/.test(tc)&&/ANA TESTE DA SILVA/.test(tc)&&/G82\.5 - Tetraplegia/.test(tc)&&/Uso cont[ií]nuo/.test(tc)&&/acamada/i.test(tc)&&/\(X\) G/.test(tc),'PDF da fralda com unidade, paciente, CID, tempo, justificativa e tamanho',tc.slice(0,600));
    confere(!/ALNO/.test(tc)&&!/718609139099603/.test(tc),'PDF da fralda sem nome do médico e sem CNS (parte de baixo em branco)');
    confere(await c.evaluate(D=>nomeArquivoDe(D,'LME'),Dc)==='Fraldas - ANA TESTE DA SILVA - 01-12-2026.pdf','nome do arquivo "Fraldas - Paciente - Data"');
    const av=await c.evaluate(D=>conferenciaDe({...D,fr_tam:'XXG',fr_just:'x '.repeat(400),idade:'76',fr_faixa:'crianca'}),Dc);
    confere(av.some(x=>/longa demais/.test(x))&&av.some(x=>/criança para paciente de 76/.test(x)),'conferência avisa justificativa longa e fralda de criança para adulto',av);
    await c.click('#novo');confere(await c.evaluate(()=>modo())==='fralda','"Novo paciente" mantém o tipo Fraldas');
    // mesmo cenário no modo novo
    const n=await pagina('novo/',MED_ALNO);await n.click('[data-seg="modelo"] button[data-v="fralda"]');await n.fill('#cola',fixture('medico_at.txt'));await n.dispatchEvent('#cola','change');
    await n.click('.step[data-ir="2"]');await n.click('#frCids .cid:has-text("G82.5")');await n.click('#frTempos .ch:has-text("Uso contínuo")');await n.click('#frFrases .ch:has-text("acamad")');await n.click('[data-seg="fr_tam"] button[data-v="G"]');
    await n.evaluate(()=>{$('data').value='2026-12-01';});const Dn=await n.evaluate(()=>coletar());const tn=textoPDF(await pdfDe(n,{...Dn,editavel:''}));
    const nm=t=>t.replace(/\s+/g,' ').trim();confere(nm(tc)===nm(tn),'fralda: PDF idêntico nos dois modos',nm(tc)===nm(tn)?'':{classico:nm(tc).slice(0,300),novo:nm(tn).slice(0,300)});
    confere(!c._erros.length&&!n._erros.length,'fraldas sem erros de JavaScript',[...c._erros,...n._erros]);await c.close();await n.close();}

  console.log('\n9. CRIE (imunobiológicos especiais) nos dois modos');
  {const c=await pagina('index.html',MED_ALNO);await c.check('[name=modelo][value=crie]');await c.fill('#cola',fixture('medico_at.txt'));await c.click('#btnCola');
    const v={};for(const k of ['cr_nasc','cr_sexo','cr_raca','cr_cpf','cr_end','cr_num','cr_compl','cr_bairro','cr_mun','cr_uf','cr_cep','tel1'])v[k]=await c.inputValue(`[name=${k}]`);
    confere(v.cr_nasc==='10/03/1950'&&v.cr_sexo==='F'&&v.cr_raca==='pardo'&&v.cr_cpf==='526.018.159-06','CRIE: nascimento, sexo, raça/cor (PARDA → Pardo) e CPF do prontuário',v);
    confere(v.cr_end==='RUA DAS FLORES'&&v.cr_num==='100'&&v.cr_compl===''&&v.cr_bairro==='CENTRO'&&v.cr_mun==='CIDADE TESTE'&&v.cr_uf==='PR'&&v.cr_cep==='85900-000','CRIE: endereço separado em rua, nº, bairro, município, UF e CEP',v);
    confere(v.tel1==='','CRIE: telefone não é preenchido');
    const r=await c.evaluate(()=>({ap:parseEndereco('AV BRASIL, S/N - 85980-000, JARDIM ZEBALLOS / GUAIRA - PR'),co:complementoDe('RG: \tComplemento:\n1234567\tAPTO 3\n\nRaça / Cor:'),
      co2:complementoDe('RG: \tComplemento:\n1234567\n\tFUNDOS\n'),rc:['PRETA','BRANCA','INDIGENA','AMARELA'].map(racaCrie)}));
    confere(r.ap.num==='S/N'&&r.ap.bairro==='JARDIM ZEBALLOS'&&r.ap.cep==='85980-000'&&r.co==='APTO 3'&&r.co2==='FUNDOS'&&r.rc.join()==='negro,branco,indio,','CRIE: variações de endereço, complemento e raça (Amarela fica em branco)',r);
    // sugestões de vacinas pela doença e pela idade (VPC20: NT 45/2026)
    const sg=await c.evaluate(()=>[sugestoesCrie('Diabetes mellitus',900),sugestoesCrie('Diabetes mellitus',4),sugestoesCrie('Diabetes mellitus',9),sugestoesCrie('Diabetes mellitus',30),
      sugestoesCrie('Transplante de medula óssea (TCTH)',300),sugestoesCrie('Asplenia anatômica ou funcional\nDoença renal crônica',600)]);
    confere(sg[0].pn20===1&&sg[1].pn20===4&&sg[2].pn20===3&&sg[3].pn20===2&&sg[4].pn20===3&&sg[5].acwy===2&&sg[5].hib===1&&sg[5].hepb===4,'CRIE: doses sugeridas da VPC20 pela idade e vacinas por condição',sg);
    await c.click('#crieBox .chip:has-text("Doença renal crônica")');
    const vac=await c.evaluate(()=>CRIE_VACINAS.filter(([id])=>$('vc_'+id).checked).map(([id])=>id+'='+$('vd_'+id).value).join());
    confere(vac==='hepb=4,pn20=1','CRIE: tocar na doença marca as vacinas sugeridas com as doses',vac);
    await c.uncheck('[name=vc_hepb]');await c.click('#crieBox .chip:has-text("Diabetes mellitus")');
    confere(!(await c.isChecked('[name=vc_hepb]')),'CRIE: vacina desmarcada pelo médico não volta a ser marcada');
    await c.fill('[name=cr_meds]','Metformina 850 mg 2x/dia');await c.fill('[name=data]','2026-12-01');
    const Dc=await c.evaluate(()=>coletar());confere(!(await c.evaluate(D=>conferenciaDe(D),Dc)).length,'CRIE: conferência sem avisos com tudo preenchido',await c.evaluate(D=>conferenciaDe(D),Dc));
    const tc=textoPDF(await pdfDe(c,{...Dc,editavel:''}));const nm=t=>t.replace(/\s+/g,' ').trim();
    confere(/USF Jardim Zeballos/.test(tc)&&/CNES: 7826117/.test(tc)&&/ALNO POIARES VIEIRA/.test(tc)&&/CRM 49410-PR/.test(tc)&&/ANA TESTE DA SILVA/.test(tc)&&/10\/03\/1950/.test(tc)&&/76 anos/.test(tc),'PDF CRIE: unidade, CNES, médico, CRM, paciente, nascimento e idade',nm(tc).slice(0,500));
    confere(/\(\s*X\s*\) Feminino/.test(nm(tc))&&/\(\s*X\s*\) Pardo/.test(nm(tc))&&/718609139099603/.test(tc)&&/526\.018\.159-06/.test(tc)&&/BEATRIZ TESTE DA SILVA/.test(tc)&&/RUA DAS FLORES/.test(tc)&&/85900-000/.test(tc),'PDF CRIE: sexo, raça, CNS, CPF, mãe e endereço',nm(tc).slice(200,900));
    confere(/Diabetes mellitus - CID E11\.9/.test(tc)&&/Metformina/.test(tc)&&/Pneumoc[oó]cica 20 \(\s*X\s*\)/.test(nm(tc))&&/Hepatite B \( \) _+ doses/.test(nm(tc))&&Dc.vd_pn20==='1'&&Dc.vd_hepb===''&&/01\/12\/2026/.test(tc),'PDF CRIE: doença com CID, medicamentos, vacina marcada com doses e data',nm(tc).slice(600,1500));
    confere(/Telefone: *$/m.test(tc)&&!/990000000/.test(tc),'PDF CRIE: telefone em branco');
    confere(await c.evaluate(D=>nomeArquivoDe(D,'LME'),Dc)==='CRIE - ANA TESTE DA SILVA - 01-12-2026.pdf','nome do arquivo "CRIE - Paciente - Data"');
    const av=await c.evaluate(D=>conferenciaDe({...D,cr_doenca:'Diabetes',vc_pn13:'1',vd_pn13:'',cr_nasc:'01/01/1930',vd_vari:'2'}),Dc);
    confere(av.some(x=>/sem CID/.test(x))&&av.some(x=>/Pneumocócica 13: falta/.test(x))&&av.some(x=>/VPC13/.test(x))&&av.some(x=>/85 anos/.test(x))&&av.some(x=>/Varicela: doses preenchidas/.test(x)),'CRIE: conferência avisa sem CID, doses faltando, VPC13, 85+ anos e vacina não marcada',av);
    const err=await c.evaluate(async D=>{try{await gerarPDF({...D,medico:'OUTRA PESSOA'});return '';}catch(e){return e.message;}},Dc);
    confere(/não conferem/.test(err),'CRIE: CNS/CRM de um médico com nome de outro bloqueia o PDF',err);
    await c.click('#novo');confere(await c.evaluate(()=>modo())==='crie'&&(await c.inputValue('[name=cr_end]'))===''&&(await c.inputValue('[name=cr_raca]'))==='','"Novo paciente" mantém o tipo CRIE e limpa endereço e raça');
    // mesmo cenário no modo novo
    const n=await pagina('novo/',MED_ALNO);await n.click('[data-seg="modelo"] button[data-v="crie"]');await n.fill('#cola',fixture('medico_at.txt'));await n.dispatchEvent('#cola','change');
    confere(await n.isVisible('[name=cr_end]')&&!(await n.isVisible('[name=peso]')),'modo novo: endereço no passo 1, peso/altura escondidos no CRIE');
    await n.click('.step[data-ir="2"]');await n.click('#crieBox .ch:has-text("Doença renal crônica")');await n.uncheck('[name=vc_hepb]');await n.click('#crieBox .ch:has-text("Diabetes mellitus")');
    await n.fill('[name=cr_meds]','Metformina 850 mg 2x/dia');await n.evaluate(()=>{$('data').value='2026-12-01';});
    const Dn=await n.evaluate(()=>coletar());const tn=textoPDF(await pdfDe(n,{...Dn,editavel:''}));
    confere(nm(tc)===nm(tn),'CRIE: PDF idêntico nos dois modos',nm(tc)===nm(tn)?'':{classico:nm(tc).slice(0,400),novo:nm(tn).slice(0,400)});
    confere(!(await n.evaluate(()=>pendencias(coletar()).filter(x=>!x.ok).length)),'modo novo: CRIE sem pendências',await n.evaluate(()=>pendencias(coletar()).filter(x=>!x.ok).map(x=>x.t)));
    confere(!c._erros.length&&!n._erros.length,'CRIE sem erros de JavaScript',[...c._erros,...n._erros]);await c.close();await n.close();}

  console.log('\n10. Doença de Alzheimer: relatório específico, MEEM e CDR nos dois modos');
  {const PTS=[4,4,3,3,1,2,1,1,1,0,1],DOM=['1','1','0.5','1','1','0.5'];
   const preencheAlz=async(p,esc='3')=>{await p.fill('[name=az_esc]',esc);for(let i=0;i<11;i++){await p.fill(`[name=az_m${i+1}]`,String(PTS[i]));await p.dispatchEvent(`[name=az_m${i+1}]`,'input');}
     for(let i=0;i<6;i++)await p.selectOption(`[name=az_c${i+1}]`,DOM[i]);};
   const c=await pagina('index.html',MED_ALNO);await c.fill('#cola',fixture('medico_at.txt'));await c.click('#btnCola');
   await c.fill('[name=med1]','Atorvastatina 20 mg (comprimido)');await c.dispatchEvent('[name=med1]','change');
   confere(!(await c.isVisible('#relAlzBox')),'card de Alzheimer escondido para atorvastatina');
   await c.fill('[name=med1]','Donepezila 10 mg (comprimido)');await c.dispatchEvent('[name=med1]','change');await c.fill('[name=q1_1]','30');
   await c.fill('[name=cid]','G30.1');await c.dispatchEvent('[name=cid]','input');await c.fill('[name=data]','2026-12-01');await c.dispatchEvent('[name=data]','change');
   confere(await c.isVisible('#relAlzBox'),'card de Alzheimer aparece com donepezila');
   confere(!(await c.isChecked('[name=az_niaaa]'))&&!(await c.isChecked('[name=az_semexcl]')),'declarações NIA-AA e "sem critérios de exclusão" começam desmarcadas');
   await preencheAlz(c);
   const v=[await c.inputValue('[name=az_meem]'),await c.inputValue('[name=az_cdr]'),await c.inputValue('[name=az_crit]')];
   confere(v.join()==='21,1,L1','MEEM soma os itens (21), CDR calculado pelos domínios (1) e critério sugerido (leve)',v);
   let av=await c.evaluate(()=>conferenciaDe(coletar()));confere(av.some(x=>/NIA-AA/.test(x))&&av.some(x=>/exclus/.test(x)),'conferência cobra as duas declarações enquanto desmarcadas',av);
   await c.check('[name=az_niaaa]');await c.check('[name=az_semexcl]');
   const Dc=await c.evaluate(()=>coletar());av=await c.evaluate(D=>conferenciaDe(D),Dc);
   confere((Dc.relatorios||[]).join()==='alz,meem,cdr'&&!av.some(x=>/Alzheimer|MEEM|CDR/.test(x)),'relatório, MEEM e CDR incluídos, sem avisos de Alzheimer',{rel:Dc.relatorios,av});
   const tc=textoPDF(await pdfDe(c,{...Dc,editavel:''}));const nm=t=>t.replace(/\s+/g,' ').trim();
   confere(/RELAT[ÓO]RIO M[ÉE]DICO ESPEC[ÍI]FICO DOEN[ÇC]A DE/.test(tc)&&/MINI-EXAME DO ESTADO MENTAL/.test(tc)&&/ESCALA CDR/.test(tc),'PDF traz relatório, MEEM e CDR');
   confere(/\( X \) G30\.1/.test(nm(tc))&&/\( X \) Donepezila/.test(nm(tc))&&/\( X \) menor ou igual a 4 anos/.test(nm(tc))&&/\( X \) Monoterapia com Donepezila/.test(nm(tc))&&/TOTAL: 30 21/.test(nm(tc)),'relatório com CID, medicamento, escolaridade e critério marcados; MEEM com total 21',nm(tc).slice(0,300));
   av=await c.evaluate(D=>conferenciaDe({...D,az_meem:'22',az_cdr:'2'}),Dc);
   confere(av.some(x=>/MEEM 22 fora da faixa/.test(x))&&av.some(x=>/CDR/.test(x)),'conferência avisa MEEM fora da faixa e CDR diferente do calculado',av);
   await c.uncheck('[name=az_inc_cdr]');confere((await c.evaluate(()=>coletar().relatorios)).join()==='alz,meem','desmarcar a escala CDR tira só o CDR do PDF');
   await c.click('#novo');confere((await c.inputValue('[name=az_meem]'))===''&&(await c.inputValue('[name=az_c1]'))===''&&await c.isChecked('[name=az_inc_cdr]'),'"Novo paciente" limpa MEEM e CDR e volta a incluir os 3 documentos');
   // mesmo cenário no modo novo
   const n=await pagina('novo/',MED_ALNO);await n.fill('#cola',fixture('medico_at.txt'));await n.dispatchEvent('#cola','change');
   await n.click('.step[data-ir="2"]');await n.evaluate(()=>addMed('Donepezila 10 mg (comprimido)'));await n.fill('[name=cid]','G30.1');await n.dispatchEvent('[name=cid]','input');
   confere(await n.isVisible('#alzCard'),'modo novo: card de Alzheimer aparece com donepezila');
   confere((await n.evaluate(()=>pendencias(coletar()).filter(x=>!x.ok).map(x=>x.t))).some(x=>/MEEM e CDR/.test(x)),'modo novo: pendência de escolaridade, MEEM e CDR');
   await preencheAlz(n);await n.check('[name=az_niaaa]');await n.check('[name=az_semexcl]');await n.evaluate(()=>{$('data').value='2026-12-01';});
   const Dn=await n.evaluate(()=>coletar());const pick=D=>{const o={};for(const k in D)if(/^az_/.test(k))o[k]=D[k];return o;};
   confere(JSON.stringify(pick(Dn))===JSON.stringify(pick(Dc))&&(Dn.relatorios||[]).join()==='alz,meem,cdr','modo novo: mesmos valores de MEEM/CDR/critério do clássico',{c:pick(Dc),n:pick(Dn)});
   const tn=textoPDF(await pdfDe(n,{...Dc,...pick(Dn),relatorios:Dn.relatorios,editavel:''}));
   confere(nm(tc)===nm(tn),'Alzheimer: PDF idêntico nos dois modos');
   confere(!c._erros.length&&!n._erros.length,'Alzheimer sem erros de JavaScript',[...c._erros,...n._erros]);await c.close();await n.close();}
}catch(e){falhas++;console.log('ERRO no roteiro de testes:',e.stack);}
await b.close();servidor.close();
console.log(`\nResultado: ${ok} verificações ok, ${falhas} falha(s).`);process.exit(falhas?1:0);})();
