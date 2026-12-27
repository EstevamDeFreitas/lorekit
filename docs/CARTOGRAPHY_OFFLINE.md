# Cartografia offline • Marcos 001 a 005

No aplicativo ou no navegador, abra **Cartografia** na barra lateral. Selecione o mundo e clique em **Novo mapa** ou **Importar .map**. A biblioteca adota o mundo padrão quando disponível. Cada mundo aceita vários mapas. Você pode renomear ou excluir um mapa pela lista. A seta no editor volta à lista.

## Interface e temas

O cabeçalho mostra o nome do mapa na biblioteca, o mundo e o estado de salvamento. Os atalhos abrem Camadas, Ferramentas e Configurações no painel nativo. O menu do Azgaar mantém os outros editores e atalhos. O idioma inicial é português do Brasil. A sessão temporária não abre automaticamente as notas de versão.

O controle de sol e lua alterna a cartografia entre claro e escuro sem recriar o mapa. A preferência `cartographyTheme` usa GlobalParameterService e começa em escuro. Os efeitos de vidro e textura acompanham AppearanceEffectsService. A paleta compartilhada está em `lorekit-frontend/src/assets/cartography-palette.css`. O arquivo `cartography/editor.css` estiliza os controles do motor, com Inter local, ícones nativos, seleção rosa e ação de novo mapa amarela. Não aplique regras aos elementos de `#map`.

## Integração

A cartografia é uma aba de visualização do TabManagerService. ComponentRegistryService carrega o editor sob demanda. Ao contrário de uma tela Angular comum, um iframe perde seu documento ao sair do DOM. WorkspaceComponent mantém uma instância conectada por aba aberta e acompanha a área do painel ativo com ResizeObserver. Ao trocar de aba, o editor fica invisível e conserva as dimensões. Ao fechar a aba, o Angular destrói o iframe e encerra o MessageChannel.

O iframe usa sandbox com scripts e identidade de origem. **Mantenha sempre uma origem diferente da aplicação**. O aplicativo transfere uma porta MessageChannel ao destino fixo. O adaptador frame.js verifica origem e janela pai. Não há preload ou IPC no motor. Armazenamento de opções e registros do motor ficam em memória por documento.

### Marco 4 — Protocolo 2

Publique o frontend e o editor juntos. A conexão envia `lorekit-map`, protocolo 2 e uma sessão aleatória. Cada documento aceita uma sessão. A resposta `ready` anuncia a versão, os tipos de elementos e as camadas controláveis. Cada comando contém protocolo, sessão e requestId. MapSession correlaciona respostas simultâneas, descarta respostas antigas e cancela chamadas pendentes ao fechar. O limite por espera é de 60 segundos.

| Operação | Comandos |
| --- | --- |
| Usar o mapa gerado na abertura ou carregar um arquivo | `map.generate`, `map.load` |
| Gravar conteúdo nativo | `map.serialize` |
| Consultar e localizar | `feature.list`, `feature.select` |
| Consultar ou alternar camadas | `layer.list`, `layer.setVisibility` |
| Ajustar o tema e abrir painéis | `theme.apply`, `panel.open` |

Clique no rótulo de uma cidade e use o botão de localização no cabeçalho para centralizá-la. O adaptador expõe cidades, estados, províncias, culturas, religiões, marcadores, zonas, rotas e rios com coordenadas disponíveis. A sessão recebe `feature.selected` e acompanha criação, exclusão e mudanças de nome, posição ou população com uma comparação após 250 ms sem alterações. O aviso `changed` indica pendência de gravação sem transmitir o mapa.

- Electron usa `lorekit-map://editor/index.html`, o ASAR empacotado e quatro recursos locais permitidos. Funciona sem rede.
- Web usa `https://mapas.lorekit.online`. O Caddy restringe a incorporação à origem do aplicativo. O pacote web inclui o motor, separado do cache offline de Histórias. O primeiro carregamento precisa de rede. Não dependa de cache para reabrir o mapa offline.
- No desenvolvimento web, execute `npm --prefix lorekit-frontend run start:maps` em outro terminal para servir o iframe em `http://127.0.0.1:4402` ao Angular da porta 4401. Para publicação, veja [deploy](../lorekit-server/deploy/README.md).

### Marco 5 — Vínculos com entidades

1. Selecione um elemento no mapa, por exemplo o nome de uma cidade.
2. A janela flutua sobre o mapa. Arraste-a pelo título para liberar a área de edição. Use **Vínculos** no cabeçalho para ocultar ou reabrir a janela.
3. Pesquise pelo nome ou título e clique em **Vincular**. Para criar uma ficha, escolha **Nova entidade**, revise o tipo e o nome sugeridos e confirme em **Criar e vincular**. A ficha fica no mundo do mapa. O Lorekit salva o mapa antes de registrar a relação. A nova ficha e o vínculo são gravados juntos. O mesmo elemento pode representar várias entidades.
4. Use **Abrir ficha** para editar o registro. Acima da ficha, clique no botão com o nome do mapa e do elemento para voltar à cartografia. O nome no botão corresponde ao momento da vinculação.
5. Use **Desvincular** para remover apenas a relação após confirmação. Renomear um elemento não altera a ficha.

A migração local 14 cria CartographyLink. Cada vínculo aponta para mapa, revisão de origem, tipo e UUID do elemento. Guarda também número interno, nome e coordenadas de referência. O adaptador grava o UUID em `lorekitId` no arquivo editável e rejeita identificadores duplicados. A busca do elemento usa o tipo e o UUID dentro do mapa. Uma importação cria outro mapa sem herdar os vínculos.

Elementos removidos ou substituídos, mapas regenerados e entidades indisponíveis no mundo aparecem em **Vínculos pendentes**. Para corrigir, vincule a entidade ao elemento escolhido e remova a referência antiga. O adaptador trata uma substituição completa do objeto como nova identidade, mesmo quando o número e o nome coincidem. Isso pode exigir revisão manual após uma edição estrutural. Os vínculos ficam no banco local e não acompanham o arquivo .map avulso.

## Salvamento e importação

A criação e a importação gravam a primeira revisão depois que o motor aceita o mapa. Use **Salvar** ou **Ctrl+S** para registrar edições. Alterações detectadas também são salvas ao voltar à lista, trocar ou fechar a aba e ao encerrar o aplicativo pelo fluxo do Electron. No navegador, salve antes de atualizar ou sair. Um alerta de saída não garante gravação. A detecção usa eventos do motor e de interação e pode sinalizar ações sem mudança efetiva. Conclua modos especiais de edição antes de salvar.

A migração local 13 cria CartographyMap e CartographyRevision. A associação usa World.id e a biblioteca mantém o nome de catálogo. A exclusão de mapa é lógica. Excluir o mundo remove seus mapas e revisões. Uma revisão contém o .map nativo comprimido com gzip como BLOB SQLite, versão, seed, data e SHA-256 do texto. Uma gravação idêntica à revisão atual não cria outra revisão. O conteúdo e a referência atual são gravados em transação. Se o gravador do DbProvider falhar, a operação é revertida em memória e o editor mantém a edição disponível para nova tentativa.

O banco local usa a persistência atômica do desktop ou o armazenamento do perfil web ativo. Mapas não entram na sincronização entre dispositivos. Limpar dados do site ou substituir o banco pode removê-los. O histórico ainda não tem interface de restauração ou política de retenção e o banco cresce conforme novas revisões são gravadas. O Marco 006 cobre esses fluxos, backup por universo, exportações e autosave periódico.

### Marco 3.1 — Compatibilidade de mapas

Importe um arquivo editável com extensão .map em texto, base64 do Azgaar ou gzip. Os limites são 32 MiB antes e depois da descompactação e 200 mil pontos. O editor aceita CRLF e LF. Versões posteriores a 1.164.0, anteriores ao limite nativo de 0.70.0 e mapas somente para leitura são recusados. Dentro dessa faixa, a compatibilidade depende da estrutura do arquivo e das migrações disponíveis no Azgaar.

O Lorekit confere o cabeçalho e os dados básicos. O editor isolado interpreta a versão de origem e aplica as migrações nativas. Apenas depois disso o Lorekit cria um mapa separado no formato atual. O arquivo original permanece intacto. Ao abrir um mapa do Marco 3, a migração acontece em memória. Salvar cria uma revisão em 1.164.0 e mantém a anterior.

O teste Windows offline importou arquivos 1.112.1, 1.139.4, 1.143.1, 1.154.0 e 1.163.2, conferindo a seed e a integridade do original. A política de segurança bloqueou fontes e texturas remotas. Na amostra 1.143.1 o Chromium também apontou caminhos SVG inválidos. A aparência de mapas antigos pode variar.

## Origem e manutenção

[Azgaar 1.164.0](https://github.com/Azgaar/Fantasy-Map-Generator/tree/2d77578cf10b91b6abd47253885c4448afc5dca3) oferece modo Vite electron com caminhos relativos e remoção de analytics. O Lorekit versiona apenas o renderer compilado em `cartography/azgaar.asar` e seus avisos. Isso dispensa submódulo, instalação de outro Electron e rede no build normal. O electron-builder copia o arquivo e as licenças para resources/cartography fora do app.asar.

Pontos de integração no upstream, relativos a src:

- main.ts carrega o catálogo e app/index.ts. app/lifecycle.ts gera e regenera o mapa.
- services/io/save.ts expõe Save.prepareMapData. O patch em services/io/load.ts cria Load.loadLorekit, que usa splitRecords, parseMapVersion e parseLoadedData com propagação de falhas.
- Os testes abrem o editor pelo rótulo de uma cidade. A prévia externa de cidades permanece desativada no pacote offline.
- index.css e assets/icons.css definem a apresentação. services/fonts.ts lista fontes externas.

Para reconstruir, instale as dependências da raiz e do frontend. Use Node 24 ou superior conforme o upstream. A validação local usou Node 22.17.1 com Vite direto. Na raiz, com uma cópia limpa dedicada ao build:

```powershell
git clone https://github.com/Azgaar/Fantasy-Map-Generator.git .azgaar-source
git -C .azgaar-source checkout --detach 2d77578cf10b91b6abd47253885c4448afc5dca3
npm ci --prefix .azgaar-source --ignore-scripts --no-audit
npm run build:cartography
```

O script build.cjs verifica o commit e a árvore, aplica alterações temporárias e restaura os fontes. Desativa registro de service worker, autosave, preview externo de cidades e entrada por arrastar arquivos ou clicar em seletores. Usa Georgia local no lugar das fontes remotas. Converte as regras padrão de distribuição de recursos em funções estáticas para evitar unsafe-eval. Remove páginas auxiliares de Dropbox e PWA. Inclui a licença MIT upstream, o relatório de dependências do Vite e a licença Font Awesome da instalação do frontend.

Para atualizar, revise o diff upstream e a origem dos assets, altere rev no script e a referência neste documento, confira os patches e rode novamente o build e os testes. Versione o ASAR e os avisos juntos. SHA-256 do artefato testado: `A50DFA30F13F0BC3C898EABC4891BA3AAC180D0DE8187D9E773CCBF0FA8C808B`.

## Validação em Windows x64

Com Electron 37.3.1, remova a variável ELECTRON_RUN_AS_NODE da sessão de teste caso a IDE a tenha configurado. Os testes de navegação usam o Playwright instalado no checkout acima e perfis separados em dist_electron/cartography-check.

```powershell
npm --prefix lorekit-frontend run build:web
npm run test:cartography
npm run build:frontend
# Com npm run run:frontend em outro terminal na porta 4401
node cartography/packaged-test.cjs --dev
# Distribuição local sem publicação
node_modules/.bin/electron-builder.cmd --win --dir --publish never --config.directories.output=dist_electron/cartography-check --config.win.signAndEditExecutable=false
node cartography/packaged-test.cjs
# Opcionalmente, valide os exemplos antigos do checkout do Azgaar
node cartography/packaged-test.cjs .azgaar-source/tests/fixtures/1.112.1.map .azgaar-source/tests/fixtures/1.139.4.map .azgaar-source/tests/fixtures/1.143.1.map .azgaar-source/tests/fixtures/1.154.0.map
```

| Cenário | Resultado |
| --- | --- |
| Build Angular | Passou com avisos de orçamento CSS e CommonJS |
| Chrome com origens simuladas e políticas do Caddy | Geração, edição de população, serialização e reabertura em outro documento, com verificação das populações. Teste do iframe com página hospedeira de teste, sem acessar produção |
| Segurança | Separação entre documentos, comando de tema inválido ignorado, APIs Node e preload ausentes no iframe |
| Testes Angular | Migrações, persistência, falha de escrita, isolamento entre mundos, abas e painéis |
| Desenvolvimento com Angular em 127.0.0.1:4401 | Abertura pela barra lateral, edição, troca de aba, mudança de painel e fechamento |
| Temas e controles | Os três atalhos ativam o painel esperado. A troca de tema mantém preenchimento, contorno, fonte e opacidade dos grupos SVG com data-layer |
| Windows win-unpacked com DNS externo e proxy bloqueados | Criação de dois mapas, edição de cidade, fechamento e reabertura, renomeação, exclusão, importação e troca de painel |

A validação cobre o pacote em pasta. Não incluiu instalador assinado, outros sistemas operacionais ou todos os editores do Azgaar. O menu nativo oculta salvar, carregar, exportar e o assistente. A biblioteca e o cabeçalho do Lorekit assumem a gravação e o carregamento. Recursos remotos, fórmulas personalizadas e atalhos de operações indisponíveis ainda podem aparecer em painéis internos. Os testes não publicam o site nem acessam contas reais.
