# Próxima versão (v1.11.0) — anotado, ainda não feito

1. **Alinhar o "X" do campo 13 (Atestado de capacidade)** no LME do Paraná Sem Dor: o X do "NÃO" sai deslocado
   para cima/esquerda do quadradinho (ver print de 01/12/2026). Conferir também o "SIM" e os demais quadradinhos.
2. **Layout mais compacto** no card "Médico e estabelecimento" (unidade, médico, CNES, estabelecimento, CNS, data,
   CRM, UF, cidade): ocupar menos espaço na tela.
3. **CID formatado automaticamente**: ao digitar `m199` vira `M19.9` — sempre maiúscula e com ponto antes do
   terceiro número (vale para o CID principal e para os CIDs secundários do Paraná Sem Dor).
4. **Cidade em maiúsculas no TER**: "Guaíra - PR" deve sair como "GUAÍRA - PR" no campo Local (todos os TERs).
5. **"Autorizo o Ministério da Saúde... ( ) Sim ( ) Não"**: marcar sempre o **Não**, em todos os TERs que tiverem essa
   opção (alguns, como insuficiência cardíaca e DRC, não têm o Sim/Não — conferir um por um).
6. **Botão Compartilhar** o PDF gerado (WhatsApp, e-mail etc.): usar o compartilhamento do sistema (Web Share API com
   arquivo) no celular/Chrome; onde não houver, oferecer baixar + atalhos (WhatsApp Web, e-mail).
7. **Quantidade do 1º mês copia sozinha para os outros 5 meses** (sem precisar do botão "="). Os outros meses continuam
   editáveis; se o usuário mudar um deles, o 1º mês não sobrescreve mais aquele campo.
8. **Pré-visualização sem como fechar**: depois de clicar em "Pré-visualizar", a janela do PDF fica aberta. Colocar botão
   "Fechar pré-visualização" (e recolher também ao clicar de novo em Pré-visualizar / Novo paciente).
