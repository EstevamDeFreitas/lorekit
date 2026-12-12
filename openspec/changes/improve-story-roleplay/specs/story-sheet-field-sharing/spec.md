# Spec Delta

## Purpose

Permitir que participantes compartilhem recortes pontuais de fichas com os leitores autorizados de uma história.

## ADDED Requirements

### Requirement: Seleção e prévia de campos da ficha

O usuário MUST poder selecionar qualquer campo visível da ficha de personagem a que tem acesso, incluindo itens, habilidades e campos configuráveis. Antes de publicar, o chat MUST mostrar uma prévia do conteúdo que será compartilhado e exigir confirmação explícita.

#### Scenario: Compartilhar um campo configurável
- **WHEN** o usuário seleciona um campo personalizado presente na tela de Personagem e confirma a prévia
- **THEN** o chat publica o rótulo e o conteúdo mostrados na prévia com a identificação do personagem, inclusive quando o personagem não possui ficha Ironpaw

#### Scenario: Cancelar a prévia
- **WHEN** o usuário cancela a prévia
- **THEN** nenhum recorte aparece no histórico

### Requirement: Leitura do recorte publicado

Participantes com acesso vigente à história MUST poder ler no chat o conteúdo selecionado tal como publicado. O recorte MUST conter apenas os dados incluídos na prévia e obedecer às permissões de leitura da história.

#### Scenario: Participante sem acesso à ficha de origem
- **WHEN** um convidado lê uma mensagem com um item ou habilidade cuja ficha de origem é privada
- **THEN** o convidado vê o recorte publicado sem ganhar acesso à ficha ou aos demais campos

#### Scenario: Valor de origem alterado
- **WHEN** o campo da ficha é editado após o envio
- **THEN** a mensagem conserva o valor apresentado no momento do envio
