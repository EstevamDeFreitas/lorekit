# Cartografia offline • Marcos 001 e 002

No aplicativo ou no navegador, abra **Cartografia** na barra lateral. A aba gera um mapa temporário. Você pode alternar entre abas ou mover a cartografia para outro painel sem perder as edições. Fechar a aba ou recarregar a página descarta o mapa. Ainda não há salvamento no universo.

## Interface e temas

O cabeçalho mostra o nome gerado e o mundo selecionado, quando houver. O mundo serve apenas de contexto visual nesta etapa. Os atalhos abrem Camadas, Ferramentas e Configurações no painel nativo. O menu do Azgaar mantém os outros editores e atalhos. O idioma inicial é português do Brasil. A sessão temporária não abre automaticamente as notas de versão.

O controle de sol e lua alterna a cartografia entre claro e escuro sem recriar o mapa. A preferência `cartographyTheme` usa GlobalParameterService e começa em escuro. Os efeitos de vidro e textura acompanham AppearanceEffectsService. A paleta compartilhada está em `lorekit-frontend/src/assets/cartography-palette.css`. O arquivo `cartography/editor.css` estiliza os controles do motor, com Inter local, ícones nativos, seleção rosa e ação de novo mapa amarela. Não aplique regras aos elementos de `#map`.

## Integração

A cartografia é uma aba de visualização do TabManagerService. ComponentRegistryService carrega o editor sob demanda. Ao contrário de uma tela Angular comum, um iframe perde seu documento ao sair do DOM. WorkspaceComponent mantém uma instância conectada por aba aberta e acompanha a área do painel ativo com ResizeObserver. Ao trocar de aba, o editor fica invisível e conserva as dimensões. Ao fechar a aba, o Angular destrói o iframe e encerra o MessageChannel.

O iframe usa sandbox com scripts e identidade de origem. **Mantenha sempre uma origem diferente da aplicação**. O aplicativo transfere uma porta MessageChannel ao destino fixo. O adaptador frame.js verifica origem e janela pai e limita os comandos a temas e painéis conhecidos. O editor informa nome, foco e prontidão, sem preload ou IPC. Armazenamento de opções e registros do motor ficam em memória por documento.

- Electron usa `lorekit-map://editor/index.html`, o ASAR empacotado e quatro recursos locais permitidos. Funciona sem rede.
- Web usa `https://mapas.lorekit.online`. O Caddy restringe a incorporação à origem do aplicativo. O pacote web inclui o motor, separado do cache offline de Histórias. O primeiro carregamento precisa de rede. Não dependa de cache para reabrir o mapa offline.
- No desenvolvimento web, execute `npm --prefix lorekit-frontend run start:maps` em outro terminal para servir o iframe em `http://127.0.0.1:4402` ao Angular da porta 4401. Para publicação, veja [deploy](../lorekit-server/deploy/README.md).

O armazenamento do Lorekit usa SQLite via sql.js, DbProvider e migrações locais. EntityTransferService trata registros e anexos. Nenhuma tabela, permissão de universo, transferência, backup ou arquivo de usuário é alterado pela cartografia. O vínculo por mundo e a validação de dados importados ficam para os próximos marcos.

## Origem e manutenção

[Azgaar 1.163.2](https://github.com/Azgaar/Fantasy-Map-Generator/tree/df91d58a39a87a8d4d45b5a7d4f93b2483b61f4d) oferece modo Vite electron com caminhos relativos e remoção de analytics. O Lorekit versiona apenas o renderer compilado em `cartography/azgaar.asar` e seus avisos. Isso dispensa submódulo, instalação de outro Electron e rede no build normal. O electron-builder copia o arquivo e as licenças para resources/cartography fora do app.asar.

Pontos de integração no upstream, relativos a src:

- main.ts carrega o catálogo e app/index.ts. app/lifecycle.ts gera e regenera o mapa.
- services/io/save.ts expõe Save.prepareMapData, services/io/load.ts contém Load.uploadMap e services/io/export.ts concentra exportações visuais e GeoJSON.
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

Para atualizar, revise o diff upstream e a origem dos assets, altere rev no script e a referência neste documento, confira os patches e rode novamente o build e os testes. Versione o ASAR e os avisos juntos. SHA-256 do artefato testado: `C636156CE0D4538B8CC775D1C3959759FF3899825B899F9E53D0F82E95B6CE6E`.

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
| Chrome com origens simuladas e políticas do Caddy | Dois ciclos de geração, edição de população e limpeza do armazenamento temporário. Teste do iframe com página hospedeira de teste, sem acessar produção |
| Segurança | Separação entre documentos, comando de tema inválido ignorado, APIs Node e preload ausentes no iframe |
| Testes Angular | 14 testes do gerenciador de abas e dos painéis passaram |
| Desenvolvimento com Angular em 127.0.0.1:4401 | Abertura pela barra lateral, edição, troca de aba, mudança de painel e fechamento |
| Temas e controles | Os três atalhos ativam o painel esperado. A troca de tema mantém preenchimento, contorno, fonte e opacidade dos grupos SVG com data-layer |
| Windows win-unpacked com DNS externo e proxy bloqueados | Abertura, geração, nome do mapa, edição, camadas, tema, Inter, troca de aba e mudança de painel preservando a instância, descarte ao fechar |

A validação cobre o pacote em pasta. Não incluiu instalador assinado, outros sistemas operacionais ou todos os editores do Azgaar. A barra principal oculta salvar, carregar, exportar e o assistente. Recursos remotos, fórmulas personalizadas e atalhos de operações indisponíveis ainda podem aparecer em painéis internos. A persistência por universo e a importação de mapas pertencem ao Marco 003.
