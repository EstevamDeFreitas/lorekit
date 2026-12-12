# Tasks

## 1. Estado dos PNJs e lateral

- [x] 1.1 Persistir vida, condições e resistências por PNJ e cena com atualização parcial versionada. Verificar que um convidado edita, outro participante recebe a atualização, uma revisão concorrente é detectada e um usuário revogado tem a alteração rejeitada.
- [x] 1.2 Ampliar a lateral e implementar os cards, os grupos com separador, as informações mecânicas e a rolagem avulsa fixa. Verificar com lista longa, cena com um único grupo, navegação por teclado e janela estreita.
- [x] 1.3 Ligar a edição de PNJ e os atalhos de disponibilização e recarga aos fluxos existentes. Verificar erros de origem indisponível, publicação da nova revisão sem alterações retroativas e preservação dos ajustes de cena.

## 2. Rolagem Ironpaw

- [x] 2.1 Reaproveitar os controles e a lógica da ficha e ampliar a projeção mecânica aprovada para a fórmula automática. Comparar ficha e chat para perícia, bônus base, percepção, ajuste manual, dificuldade e retorno ao modo automático.
- [x] 2.2 Suportar no servidor fórmula personalizada e manter alvo, oposição e tipos de registro do chat. Verificar rejeição de fórmulas inválidas, persistência da fórmula efetiva, estabilidade de reenvios e compatibilidade com registros anteriores.

## 3. Aparência e fundos

- [ ] 3.1 Aplicar transparência do Lorekit ao modal, painel e registros de rolagem, editor e combobox, usando a cor publicada do personagem e o destaque primário nas ações principais. Verificar legibilidade, foco e funcionamento dos menus sobre diferentes fundos.
- [x] 3.2 Persistir cor e imagem lateral da história e cor da cena. Verificar precedência e fallback de cor ao trocar de cena e confinamento da imagem à lateral.
- [x] 3.3 Adicionar marcação por imagem ao compositor, ao contrato de mensagens e à leitura por posição no histórico. Verificar mensagens antigas, anexos desmarcados, múltiplos anexos marcados, troca de cena e restauração de rascunho.

## 4. Recortes da ficha

- [ ] 4.1 Implementar seleção e prévia para qualquer campo visível da ficha, incluindo tipos configuráveis e compostos. Verificar que a prévia corresponde ao conteúdo selecionado e cancelar não publica.
- [ ] 4.2 Persistir, entregar, renderizar, armazenar em cache e exportar o recorte. Verificar leitura por convidado autorizado sem acesso à origem, valor preservado após edição da ficha e restrição de leitura após revogação.

## 5. Verificação integrada

- [ ] 5.1 Executar uma sessão com duas contas, duas cenas e histórico anterior à mudança. Verificar ordem da lateral, edição compartilhada de PNJ, recarga, rolagem personalizada, personalização, seleção do fundo e leitura de recortes após reconectar e reabrir a história.
