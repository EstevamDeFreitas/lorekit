# Cartografia offline • Marcos 001 a 003

No aplicativo ou no navegador, abra **Cartografia** na barra lateral. Selecione o mundo e clique em **Novo mapa** ou **Importar .map**. A biblioteca adota o mundo padrão quando disponível. Cada mundo aceita vários mapas. Você pode renomear ou excluir um mapa pela lista. A seta no editor volta à lista.

## Interface e temas

O cabeçalho mostra o nome do mapa na biblioteca, o mundo e o estado de salvamento. Os atalhos abrem Camadas, Ferramentas e Configurações no painel nativo. O menu do Azgaar mantém os outros editores e atalhos. O idioma inicial é português do Brasil. A sessão temporária não abre automaticamente as notas de versão.

O controle de sol e lua alterna a cartografia entre claro e escuro sem recriar o mapa. A preferência `cartographyTheme` usa GlobalParameterService e começa em escuro. Os efeitos de vidro e textura acompanham AppearanceEffectsService. A paleta compartilhada está em `lorekit-frontend/src/assets/cartography-palette.css`. O arquivo `cartography/editor.css` estiliza os controles do motor, com Inter local, ícones nativos, seleção rosa e ação de novo mapa amarela. Não aplique regras aos elementos de `#map`.

## Integração

A cartografia é uma aba de visualização do TabManagerService. ComponentRegistryService carrega o editor sob demanda. Ao contrário de uma tela Angular comum, um iframe perde seu documento ao sair do DOM. WorkspaceComponent mantém uma instância conectada por aba aberta e acompanha a área do painel ativo com ResizeObserver. Ao trocar de aba, o editor fica invisível e conserva as dimensões. Ao fechar a aba, o Angular destrói o iframe e encerra o MessageChannel.

O iframe usa sandbox com scripts e identidade de origem. **Mantenha sempre uma origem diferente da aplicação**. O aplicativo transfere uma porta MessageChannel ao destino fixo. O adaptador frame.js verifica origem e janela pai e valida o protocolo 1 e usa uma sessão por documento. O editor informa foco, prontidão e alterações. Cada solicitação de inicialização ou serialização recebe um requestId e tem limite de 60 segundos. O Angular aceita respostas da sessão e solicitação em curso. Não há preload ou IPC no motor. Armazenamento de opções e registros do motor ficam em memória por documento.

- Electron usa `lorekit-map://editor/index.html`, o ASAR empacotado e quatro recursos locais permitidos. Funciona sem rede.
- Web usa `https://mapas.lorekit.online`. O Caddy restringe a incorporação à origem do aplicativo. O pacote web inclui o motor, separado do cache offline de Histórias. O primeiro carregamento precisa de rede. Não dependa de cache para reabrir o mapa offline.
- No desenvolvimento web, execute `npm --prefix lorekit-frontend run start:maps` em outro terminal para servir o iframe em `http://127.0.0.1:4402` ao Angular da porta 4401. Para publicação, veja [deploy](../lorekit-server/deploy/README.md).

## Salvamento e importação

A criação e a importação gravam a primeira revisão depois que o motor aceita o mapa. Use **Salvar** ou **Ctrl+S** para registrar edições. Alterações detectadas também são salvas ao voltar à lista, trocar ou fechar a aba e ao encerrar o aplicativo pelo fluxo do Electron. No navegador, salve antes de atualizar ou sair. Um alerta de saída não garante gravação. A detecção usa eventos do motor e de interação e pode sinalizar ações sem mudança efetiva. Conclua modos especiais de edição antes de salvar.

A migração local 13 cria CartographyMap e CartographyRevision. A associação usa World.id e a biblioteca mantém o nome de catálogo. A exclusão de mapa é lógica. Excluir o mundo remove seus mapas e revisões. Uma revisão contém o .map nativo comprimido com gzip como BLOB SQLite, versão, seed, data e SHA-256 do texto. Uma gravação idêntica à revisão atual não cria outra revisão. O conteúdo e a referência atual são gravados em transação. Se o gravador do DbProvider falhar, a operação é revertida em memória e o editor mantém a edição disponível para nova tentativa.

O banco local usa a persistência atômica do desktop ou o armazenamento do perfil web ativo. Mapas não entram na sincronização entre dispositivos. Limpar dados do site ou substituir o banco pode removê-los. O histórico ainda não tem interface de restauração ou política de retenção e o banco cresce conforme novas revisões são gravadas. O Marco 006 cobre esses fluxos, backup por universo, exportações e autosave periódico.

A importação aceita .map de texto editável do Azgaar 1.163.2, com 57 registros separados por CRLF, até 32 MiB e 200 mil pontos. Arquivos de outras versões, .gz, modo somente leitura e variantes em base64 não são aceitos nesta etapa. Um arquivo importado ganha um mapa separado. O processo valida o cabeçalho e a estrutura, executa o carregador nativo no iframe e só então solicita nova serialização. O conteúdo SVG não é inserido no DOM Angular.

## Origem e manutenção

[Azgaar 1.163.2](https://github.com/Azgaar/Fantasy-Map-Generator/tree/df91d58a39a87a8d4d45b5a7d4f93b2483b61f4d) oferece modo Vite electron com caminhos relativos e remoção de analytics. O Lorekit versiona apenas o renderer compilado em `cartography/azgaar.asar` e seus avisos. Isso dispensa submódulo, instalação de outro Electron e rede no build normal. O electron-builder copia o arquivo e as licenças para resources/cartography fora do app.asar.

Pontos de integração no upstream, relativos a src:

- main.ts carrega o catálogo e app/index.ts. app/lifecycle.ts gera e regenera o mapa.
- services/io/save.ts expõe Save.prepareMapData, services/io/load.ts expõe Load.parseLoadedData por patch com propagação de falhas e services/io/export.ts concentra exportações visuais e GeoJSON.
- renderers/draw-burg-icons.ts gera elementos SVG com data-id. controllers/political/burgs/burg-editor.ts expõe BurgEditor.open. Apenas os testes leem FMG.pack para conferir a edição.
- index.css e assets/icons.css definem a apresentação. services/fonts.ts lista fontes externas.

Para reconstruir, instale as dependências da raiz e do frontend. Use Node 24 ou superior conforme o upstream. A validação local usou Node 22.17.1 com Vite direto. Na raiz, com uma cópia limpa dedicada ao build:

```powershell
git clone https://github.com/Azgaar/Fantasy-Map-Generator.git .azgaar-source
git -C .azgaar-source checkout --detach df91d58a39a87a8d4d45b5a7d4f93b2483b61f4d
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
