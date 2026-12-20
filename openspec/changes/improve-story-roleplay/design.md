# Design

## Context

A tela usa revisões publicadas de locutores, um formulário de rolagem próprio e um marcador de fundo derivado dos anexos. A ficha Ironpaw já tem controles de perícia, percepção e fórmula automática ou manual. A base funcional e as garantias de entrega estão descritas em `story-roleplay-chat`.

## Goals / Non-Goals

**Goals**

- Compartilhar a preparação mecânica entre ficha e chat e manter a resolução publicada no servidor.
- Sincronizar aparência, recortes da ficha e estado de PNJs com a leitura online e o cache já usados pelas Histórias.

## Decisions

### Separar a área rolável do rodapé

Renderizar grupos por tipo a partir dos locutores da cena, com retratos pela infraestrutura de assets vigente. Manter o rodapé em uma região própria da lateral e prever acesso no layout compacto. Reutilizar os componentes de botões, modal, editor e combobox, com a transparência habilitada no contexto da história. Manter a vinculação de origem e a autorização existentes na ação de recarga, com feedback de origem indisponível.

### Compartilhar a preparação da rolagem

Extrair os controles e a lógica de preparação reutilizáveis para evitar divergência entre ficha e chat. Disponibilizar na projeção publicada somente as opções mecânicas aprovadas necessárias ao cálculo automático. O chat fornece os campos extras de submissão. O servidor resolve contra a revisão autorizada, valida sintaxe e limites de fórmula manual, sorteia e registra a fórmula efetiva e seu modo. Incluir o estado aplicável do PNJ na resolução quando condições ou resistências tiverem efeito mecânico explícito.

### Persistir estado de PNJ por cena

Inicializar o estado com os dados da publicação, vinculando-o à identidade do PNJ na cena. Aplicar alterações parciais com controle de versão, checagem de participação vigente e eventos ordenados. Uma revisão desatualizada deve receber o estado atual e permitir nova edição. A recarga de dados de origem preserva as alterações de cena. A granularidade por cena isola o catálogo e permite evoluir o estado sem reescrever revisões históricas de locutor.

### Persistir preferências e marcações

Armazenar a cor principal e o asset lateral na história e a cor opcional na cena. Aplicar o destaque de cena sobre o da história e usar o tema do sistema como fallback. A publicação de marcações usa metadados de anexos, com retenção e autorização de assets da história. No cálculo do fundo, somente a última imagem explicitamente marcada por mensagem gera o marcador. Ausência de marcação equivale a desmarcado. Conservar o comportamento de leitura por posição e os limites de cena já existentes.

### Publicar recortes com conteúdo congelado

Usar um tipo de mensagem que contenha o recorte mostrado na prévia. O seletor usa os campos que a ficha disponibiliza ao usuário, com apresentação adequada a cada tipo, incluindo texto rico, lista, mídia e referências. Materializar no contexto da história os recursos incluídos na prévia e normalizar o conteúdo com os mesmos limites, sanitização e política de assets das mensagens. A mensagem pode ser exibida, sincronizada e exportada sem consultar a ficha privada ou depender do valor atual na origem.

## Risks / Trade-offs

- Edições simultâneas de PNJ podem conflitar. Exibir o estado atual e conservar a edição pendente para revisão antes de tentar novamente.
- Sobreposição de cores e fundos pode reduzir a legibilidade. Aplicar superfícies e contraste do tema e manter rótulos para ações essenciais.
- Recortes com informações compostas podem publicar mais dados do que o leitor espera. A prévia usa a mesma representação renderizada depois do envio e mostra o conteúdo incluído.

## Migration Plan

- Introduzir metadados opcionais, valores padrão e o estado de PNJ inicializado a partir das revisões existentes. Coordenar backend e frontend antes de habilitar os novos tipos de evento e mensagem.
- Mensagens anteriores seguem legíveis. Anexos antigos são tratados como desmarcados, sem migração do fundo automático.
- Atualizar a leitura por cache e a exportação junto aos novos contratos. Em rollback, preservar relatos, assets, marcações e recortes persistidos.
