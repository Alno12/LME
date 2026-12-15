# Preenchedor de LME (CEAF 2026)

Página web (`index.html` = modo clássico; `novo/` = modo novo, beta) para preencher o Laudo de Solicitação, Avaliação e Autorização de Medicamentos (LME) e gerar o PDF pronto para imprimir/assinar.

- Escreve sobre o formulário oficial em branco (`lme-2026.pdf`); campos 17 e 23 (assinaturas) ficam em branco.
- Busca nos 344 medicamentos do CEAF (`meds.js`, extraídos do próprio formulário).
- Dados do médico/CNES ficam salvos no navegador; dados do paciente não são guardados.
- Tudo roda localmente no navegador — nada é enviado a servidores.

Uso local: `python3 -m http.server` nesta pasta e abrir http://localhost:8000.

## Versões

Número e data aparecem no topo da página; clicar neles mostra o histórico. Ao abrir uma versão nova, a página mostra um aviso com as novidades (uma vez por navegador).
Ao publicar uma mudança: acrescente um item no topo de `HISTORICO` em `index.html` (versão, data, hora, novidades), registre aqui e crie a tag `vX.Y.Z`.

| Versão | Data e hora | Mudanças |
|---|---|---|
| 1.19.0 | 15/12/2026 13:40 | Alzheimer: Relatório Específico, MEEM (soma dos itens) e escala CDR (domínios marcados, escore sugerido) saem com donepezila/galantamina/rivastigmina/memantina; critério de inclusão sugerido; declarações nunca pré-marcadas |
| 1.18.1 | 14/12/2026 11:42 | Fraldas: formulário sem o fundo verde das tabelas (economia de tinta); bordas, textos e campos no mesmo lugar |
| 1.18.0 | 10/12/2026 13:14 | Novo tipo de documento: CRIE — imunobiológicos especiais (SESA-PR, `ter/crie.pdf`) nos dois modos — paciente, raça/cor e endereço do prontuário; doença de base com CID; vacinas sugeridas pela doença e idade (VPC20: NT 45/2026); telefone, registro vacinal e assinatura em branco |
| 1.17.0 | 09/12/2026 09:13 | Novo tipo de documento: Fraldas (Prefeitura de Guaíra, `ter/fraldas.pdf`) nos dois modos — CIDs, tempo de uso, justificativa com frases, tamanho adulto/criança; identificação do médico e parte de baixo em branco; "Novo paciente" mantém o tipo |
| 1.16.1 | 06/12/2026 23:25 | Correções da revisão: anamnese que não cabe no campo 11 (aviso e corte no quadro); tela limpa ao trocar de paciente; rascunho mantém meses/LDL à mão e CID do CEAF; Compartilhar apaga rascunho; Imprimir (modo novo) com conferência; frases/lista de medicamentos no núcleo; liberação de memória; +9 testes |
| 1.16.0 | 03/12/2026 10:17 | Modo clássico: 2 linhas de medicamento + botão "Adicionar medicamento"; chips dos medicamentos mais usados (lista `MEDS_FAVORITOS` no núcleo, a mesma do modo novo); botões 30/60 por linha |
| 1.15.0 | 03/12/2026 09:10 | Conferência antes de gerar (só alerta); CNS/CPF validados pelo dígito verificador; TERs Alzheimer, oxibutinina e epilepsia; aviso com link do TER oficial quando não há TER automático; rascunho recuperável; testes automáticos no GitHub Actions |
| 1.14.0 | 01/12/2026 15:51 | Relatório médico específico DM2 (dapagliflozina) preenchido junto com LME e TER (`ter/rel_dm2.pdf`); data de nascimento do prontuário; dados do médico amarrados (troca completa, conferência antes de gerar); CRM da Dra. Patricia |
| 1.13.0 | 01/12/2026 10:48 | Modo novo (beta) em `/novo/` — 3 passos, prévia ao vivo, painel do que falta; núcleo compartilhado `nucleo.js` (mesmo PDF nos dois modos); médico, CRM e estabelecimento nunca vêm do prontuário; v1.12.0 arquivada em `/v1.12.0/` |
| 1.12.0 | 30/11/2026 23:22 | Botão "Outro medicamento (mesmo paciente)"; LDL por Friedewald; exames numa linha separada por vírgula; TFG sem "(CKD-EPI 2021)" no texto; rádios opcionais podem ser desmarcados |
| 1.11.1 | 30/11/2026 21:28 | Data da solicitação sempre a de hoje (editável); colar o prontuário não muda mais a data; "Novo paciente" volta para hoje |
| 1.11.0 | 30/11/2026 21:11 | Compartilhar PDF (WhatsApp, e-mail); 1º mês copia para os demais; CID formatado (M19.9); card do médico compacto; TER com cidade em maiúsculas e "Não" marcado na autorização; X centralizado no LME do Paraná Sem Dor; fechar pré-visualização |
| 1.10.0 | 30/11/2026 20:53 | TER do Programa Paraná Sem Dor (`ter/prsdor.pdf`) com o medicamento marcado; pergunta "Programa Paraná Sem Dor?" ao escolher codeína, morfina, metadona ou gabapentina; painel de exames (CT, HDL, LDL, TRIG, HbA1c, glicemia, creatinina) com TFG pela CKD-EPI 2021 |
| 1.9.0 | 30/11/2026 20:44 | LME do Programa Paraná Sem Dor (`lme-prsdor.pdf`): CID R52.1/R52.2, CIDs secundários, anamnese estruturada (dor > 30 dias, EVA, refratariedade), nome social; troca automática ao escolher codeína; Enter avança campos (peso → altura); nome do arquivo sem acentos |
| 1.8.0 | 30/11/2026 19:35 | App instalável pelo Chrome (PWA, funciona offline); checklist de documentos para imprimir (inicial/adequação/renovação); nome do arquivo "LME - Medicamento - Paciente - Data"; PDF editável; frases rápidas na anamnese; v1.7.0 arquivada em `/v1.7.0/` |
| 1.7.0 | 30/11/2026 18:56 | TER preenchido e impresso junto com o LME (dislipidemia, DM2, insuficiência cardíaca, DRC, clopidogrel, asma — `ter/`); campos CRM, UF, cidade e CNS do paciente; links para baixar TER/relatórios/LME oficiais; dados SESA-PR de donepezila, memantina, rivastigmina e galantamina; aviso formoterol+budesonida na DPOC; ao colar, anamnese e campos 18/19 em branco |
| 1.6.0 | 30/11/2026 14:50 | CIDs, diagnóstico e documentos exigidos (inicial/adequação/renovação) da SESA-PR para os medicamentos principais (`sesa.js`); medicamentos estaduais na busca; documentos filtrados pelo CID; diagnóstico por extenso; campo 13 sem pré-marcação; botão Limpar tudo; leitura de consulta agendada (Ag); quebras de linha da anamnese no PDF; hora na versão |
| 1.5.0 | 30/11/2026 14:09 | CID e diagnóstico mostram só os CIDs do protocolo dos medicamentos escolhidos (`cids.js`); telefone não é mais preenchido pelo cadastro; número e data da versão na página e aviso de novidades |
| 1.4.0 | 30/11/2026 14:04 | Peso, altura, médico e unidade lidos em qualquer formato de colagem; rascunho de anamnese com DM/HAS de "Outros", alergia medicamentosa e tipo de glicemia; configuração da Netlify |
| 1.3.0 | 30/11/2026 08:55 | Opções de marcar para unidade (CNES) e médico (CNS) |
| 1.2.0 | 30/11/2026 08:15 | Importa peso, altura, médico, unidade, data e rascunho de anamnese do prontuário |
| 1.1.0 | 30/11/2026 08:13 | Colar dados do cadastro do paciente |
| 1.0.0 | 25/11/2026 15:23 | Primeira versão: formulário, lista de medicamentos do CEAF e geração do PDF |

### Publicação
A Netlify publica a cada mudança na `main` (branch de produção configurada na Netlify). Para economizar créditos, as mudanças são acumuladas na branch de desenvolvimento e só vão para a `main` depois da aprovação do responsável.
