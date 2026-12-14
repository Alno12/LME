# Regras do projeto (Preenchedor de LME)

## Publicação — só com aprovação
- A Netlify publica automaticamente a branch `main` (produção). Cada publicação gasta créditos.
- Desenvolver e salvar sempre na branch de desenvolvimento (`claude/gallant-galileo-mci7nd`). Push nela é livre: não publica nada.
- **Nunca** enviar para a `main` sem o responsável aprovar explicitamente a versão (ex.: "aprovo a 1.7.0").
- Acumular várias mudanças numa mesma versão. Antes de pedir aprovação, listar as mudanças que entram.
- A prévia para testes é o artifact do claude.ai, não a Netlify.

## Versão
- Toda versão publicada tem número (semver `X.Y.Z`), data e horário (fuso de Brasília).
- Ao publicar: acrescentar item no topo de `HISTORICO` em `index.html` (`v`, `data`, `hora`, `novidades`),
  registrar a linha na tabela do `README.md` e criar a tag `vX.Y.Z`.
- Enquanto a versão está em preparação, `hora` fica `'--:--'`; o horário real é preenchido no momento de enviar para a `main`.
- O aviso de novidades aparece sozinho para quem abre uma versão nova (controle em `localStorage` `lme-versao-vista`).

## Antes de publicar — testar
- Colagem do prontuário nos formatos já vistos (com tabulações, espaços, uma célula por linha; consulta "At" e só "Ag").
- CIDs/documentos dos medicamentos principais: dapagliflozina, atorvastatina, clopidogrel, ciprofibrato, fenofibrato,
  mesalazina, codeína, oxibutinina, formoterol+budesonida (Alenia), gabapentina.
- Geração do PDF (anamnese com várias linhas), aviso de novidades, botões "Novo paciente" e "Limpar tudo".
- Fraldas (Prefeitura de Guaíra, `ter/fraldas.pdf`, desde a v1.17.0): só a parte do médico é preenchida; identificação do médico
  fica para o carimbo e a parte de baixo ("Unidade de Saúde": CNS, D.N., endereço, telefone, parecer) fica SEMPRE em branco.
- CRIE (SESA-PR, `ter/crie.pdf`, desde a v1.18.0): raça/cor e endereço vêm do prontuário; telefone, quadro de registro vacinal
  e assinatura ficam SEMPRE em branco. Vacinas são só SUGERIDAS pela doença/idade (VPC20: NT 45/2026) e o médico confere.
- Alzheimer (desde a v1.19.0): relatório específico, MEEM e CDR (`ter/rel_alzheimer.pdf`, `meem.pdf`, `cdr.pdf`) saem com
  donepezila/galantamina/rivastigmina/memantina; declarações NIA-AA e "sem critérios de exclusão" NUNCA vêm marcadas.

## Preferências do usuário
- Telefone do paciente não é preenchido automaticamente.
- Campo 13 (capaz/incapaz) nunca vem pré-marcado.
- Médico, CRM e estabelecimento NUNCA vêm do prontuário colado: só do card "Médico e estabelecimento".
- Dados da SESA-PR (`sesa.js`): consultar o serviço com pausa longa entre buscas (≥ 60 s); ele bloqueia excesso de pedidos.

## Versões arquivadas e app instalável
- Versões que o usuário quis preservar ficam congeladas em `/vX.Y.Z/` (cópia completa dos arquivos, sem aviso de novidades,
  com faixa "Versão arquivada") e num ramo `versao-X.Y.Z`. Nunca alterar essas cópias.
- O app é instalável (PWA): `manifest.webmanifest`, `sw.js`, `icons/`. Ao criar arquivo novo que a página carrega
  (ex.: TER novo em `ter/`), incluí-lo em `ESSENCIAIS` no `sw.js` e trocar o nome do `CACHE` (lme-cache-vN).

## Dois modos (desde a v1.13.0)
- **Clássico**: `index.html` (raiz). **Modo novo** (beta, 3 passos + prévia ao vivo): `novo/index.html`.
- A lógica comum (leitura do prontuário, CIDs/protocolos SESA-PR, TERs, cálculos, geração do PDF) fica em `nucleo.js`.
  Correção de regra ou de PDF vai no núcleo e vale para os dois modos.
- Os dois modos compartilham no navegador: `lme-medico` (médico/unidade), `lme-frases`, `lme-editavel`.
- Antes de publicar: comparar PDFs do clássico com a referência (pixel a pixel) e o mesmo cenário nos dois modos.
- Dados do médico sempre amarrados (nome, CNS, CRM, UF do MESMO médico): médico cadastrado (MEDICOS em `nucleo.js`) sai sempre
  com os dados do cadastro; CNS/CRM de um cadastrado com nome de outro bloqueia o PDF (`conferirMedico`). Testar com `t28/t29`.

## Testes automáticos (desde a v1.15.0)
- `testes/rodar.js` (pacientes fictícios em `testes/fixtures/`) roda no GitHub Actions a cada push (`.github/workflows/testes.yml`).
- Antes de enviar para a `main`, conferir que o commit da branch de desenvolvimento está ✓ no GitHub
  (`gh api repos/Alno12/LME/commits/<sha>/check-runs`). Rodar localmente: `node testes/rodar.js`.
- Nunca colocar dados de pacientes reais em `testes/` (o repositório guarda tudo).
