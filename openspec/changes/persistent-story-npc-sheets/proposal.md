## Why

Um arquétipo pode representar vários indivíduos. Hoje a cena guarda parte do estado de cada PNJ e permite edição ampla. O grupo precisa reencontrar o mesmo indivíduo com suas feridas, objetos e descobertas, sem expor segredos aos demais participantes.

## What Changes

- Importar cópias independentes e reutilizar a mesma ficha entre cenas da história. Listar os indivíduos no Gerenciador de Conteúdo com filtro por história.
- Abrir o mesmo modal no gerenciador e na cena, com a identidade visual do Ironpaw, personalização completa, recursos, inventário e rolagens no chat.
- **BREAKING** Restringir edição e rolagens ao criador e aos editores delegados. Exibir inicialmente apenas a identidade básica e permitir revelar ou ocultar campos, seções e registros.
- Preservar o histórico e preparar a identidade para futura promoção a personagem. A conversão fica fora desta entrega.

## Capabilities

### New Capabilities

- `story-npc-sheets` — ciclo de vida, ficha, permissões, visibilidade e integração com cenas.

### Modified Capabilities

Nenhuma especificação publicada. A regra de edição e estado por cena em `story-scene-tools` ainda pertence à mudança ativa `improve-story-roleplay` e será substituída para PNJs persistentes.

## Impact

Afeta o Angular, os contratos de Histórias, a persistência do servidor, as permissões, o cache, os eventos e as rolagens. Coordenar com `story-roleplay-chat` e `improve-story-roleplay` na integração.

## Publicação

Publicar **backend e frontend**, com migração e proteção dos dados no servidor antes de habilitar a nova interface.
