# Preenchedor de LME (CEAF 2026)

Página web (`index.html`) para preencher o Laudo de Solicitação, Avaliação e Autorização de Medicamentos (LME) e gerar o PDF pronto para imprimir/assinar.

- Escreve sobre o formulário oficial em branco (`lme-2026.pdf`); campos 17 e 23 (assinaturas) ficam em branco.
- Busca nos 344 medicamentos do CEAF (`meds.js`, extraídos do próprio formulário).
- Dados do médico/CNES ficam salvos no navegador; dados do paciente não são guardados.
- Tudo roda localmente no navegador — nada é enviado a servidores.

Uso local: `python3 -m http.server` nesta pasta e abrir http://localhost:8000.

## Versões

O número da versão aparece no topo da página (constante `VERSAO` em `index.html`).
Ao publicar uma mudança: aumente o número, registre aqui e crie a tag `vX.Y.Z`.

| Versão | Mudanças |
|---|---|
| 1.5.0 | CID e diagnóstico mostram só os CIDs do protocolo dos medicamentos escolhidos (`cids.js`); telefone não é mais preenchido pelo cadastro; número de versão na página |
| 1.4.0 | Peso, altura, médico e unidade lidos em qualquer formato de colagem; rascunho de anamnese com DM/HAS de "Outros", alergia medicamentosa e tipo de glicemia; configuração da Netlify |
| 1.3.0 | Opções de marcar para unidade (CNES) e médico (CNS) |
| 1.2.0 | Importa peso, altura, médico, unidade, data e rascunho de anamnese do prontuário |
| 1.1.0 | Colar dados do cadastro do paciente |
| 1.0.0 | Primeira versão: formulário, lista de medicamentos do CEAF e geração do PDF |
