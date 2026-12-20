# Spec Delta

## Purpose

Permitir que os participantes consultem os personagens e conduzam a mecânica Ironpaw durante uma cena da história.

## ADDED Requirements

### Requirement: Painel de participantes da cena

A história MUST mostrar uma lateral direita mais larga com cards de personagens e PNJs, os personagens primeiro e um separador em linha quando ambos os grupos estiverem presentes. A lista MUST rolar independentemente da ação Rolagem avulsa no rodapé.

#### Scenario: Cena com vários participantes
- **WHEN** uma cena tem personagens e PNJs suficientes para ocupar toda a altura do painel
- **THEN** os personagens aparecem primeiro com retrato e cor publicada, os PNJs aparecem abaixo do separador com tratamento neutro, e Rolagem avulsa permanece visível durante a rolagem da lista

### Requirement: Consulta e recarga de personagem

Cada card MUST exibir a vida disponível e oferecer um botão que abre as condições atuais e resistências. O card de personagem MUST oferecer acesso direto à recarga da publicação a partir da ficha vinculada para quem puder republicá-la.

#### Scenario: Consultar os dados atuais
- **WHEN** o participante abre Condições e resistências
- **THEN** o painel apresenta os valores da cena ou da revisão publicada, distinguindo ausência de condições de informação indisponível

#### Scenario: Atualizar a ficha vinculada
- **WHEN** um usuário autorizado recarrega um personagem com origem acessível
- **THEN** o card reflete a revisão publicada mais recente e as mensagens anteriores mantêm a revisão original

### Requirement: Estado compartilhado de PNJ

Qualquer participante com acesso vigente à história MUST poder editar vida, condições e resistências da cópia do PNJ na sua cena. A atualização MUST ser persistida e refletida para os demais participantes da história.

#### Scenario: Convidado edita PNJ
- **WHEN** um convidado da história altera a vida, as condições ou as resistências de um PNJ da cena
- **THEN** os demais participantes recebem os novos valores e o catálogo de origem e as outras cenas conservam seus próprios dados

#### Scenario: Acesso revogado
- **WHEN** um usuário sem acesso vigente tenta editar o PNJ
- **THEN** a alteração é rejeitada e o estado compartilhado permanece como estava

### Requirement: Rolagem tática equivalente à ficha

A rolagem de personagem MUST oferecer os controles e opções aplicáveis da ficha Ironpaw, incluindo perícia, bônus base, percepção quando aplicável, ajuste manual, dificuldade, fórmula editável e retorno à fórmula automática. As opções adicionais do chat MUST continuar disponíveis.

#### Scenario: Alternar fórmula no chat
- **WHEN** o usuário escolhe uma perícia e um bônus de percepção, personaliza a fórmula e aciona Usar automática
- **THEN** a fórmula volta a refletir os controles selecionados segundo as mesmas regras da ficha

#### Scenario: Publicar a fórmula personalizada
- **WHEN** o usuário confirma uma fórmula personalizada válida para um teste, ataque ou defesa
- **THEN** o chat registra a fórmula efetivamente usada e o resultado calculado pelo servidor, junto aos vínculos de alvo e oposição selecionados

#### Scenario: Fórmula inválida
- **WHEN** o usuário informa uma fórmula fora da sintaxe ou dos limites aceitos
- **THEN** o sistema indica o erro e impede a publicação da rolagem
