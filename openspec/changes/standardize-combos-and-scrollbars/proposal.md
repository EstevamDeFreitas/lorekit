## Why

O Gerenciador de Conteúdo, a ficha de personagem e outras telas misturavam seletores nativos com o combo do Lorekit. Várias áreas de rolagem também dependiam de estilos locais.

## What Changes

- Usar o combo compartilhado nos seletores de Ironpaw, calendários, linhas do tempo e editor de texto.
- Aceitar opções declaradas no template, preservar tipos e integrar o controle a formulários reativos e ngModel.
- Aplicar a barra de rolagem do Lorekit por padrão nas páginas, nos painéis e nas sobreposições. Preservar a ocultação intencional da barra de navegação.

## Impact

Somente componentes, estilos e testes do frontend. Permanecem os controles especializados de busca de entidades e de seleção de locutores com retrato.

## Publicação

Apenas o frontend.
