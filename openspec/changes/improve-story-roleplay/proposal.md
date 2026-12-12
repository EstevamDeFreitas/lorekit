# Proposal

## Why

O chat de Histórias precisa oferecer as ferramentas da ficha Ironpaw durante a cena e facilitar a leitura dos participantes, a gestão de PNJs e o compartilhamento de informações.

## What Changes

- Ampliar a lateral direita com cards agrupados, indicadores mecânicos, recarga por personagem e rolagem avulsa no rodapé.
- Aplicar os padrões de transparência e destaque do Lorekit e as cores dos personagens às rolagens.
- Alinhar a rolagem de personagem à ficha Ironpaw, com fórmula personalizada e as opções adicionais do chat.
- Permitir a qualquer participante da história editar vida, condições e resistências dos PNJs da cena.
- Configurar cor principal e fundo lateral da história, cor por cena e ativação explícita do fundo do chat por imagem. **BREAKING** Imagens antigas continuam no histórico e deixam de definir o fundo automaticamente.
- Publicar qualquer campo autorizado da ficha no chat com prévia e leitura pelos participantes.

## Capabilities

### New Capabilities

- `story-scene-tools` — painel de participantes, estado de PNJs e paridade de rolagem.
- `story-appearance` — padrões visuais, personalização e fundos explícitos.
- `story-sheet-field-sharing` — publicação de recortes da ficha no histórico.

### Modified Capabilities

## Impact

Frontend Angular, contratos e persistência de Histórias, eventos e cache, regras compartilhadas de rolagem e representação de fichas. A implementação depende da base em `story-roleplay-chat`, cujas specs ainda estão na change ativa. Conciliar as duas changes na ordem de implementação e arquivamento.
