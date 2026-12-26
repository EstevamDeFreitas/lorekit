# Cartografia offline • Marco 001

No Lorekit desktop, abra **Cartografia** na barra lateral. O primeiro mapa é gerado automaticamente. Clique numa cidade e altere a população. **Fechar editor** volta ao espaço de trabalho e descarta a sessão, inclusive alterações. Ainda não há salvamento no universo.

## Integração

O Angular usa rotas hash e mantém o espaço de trabalho em MainUiComponent. A rota lazy `/app/cartography` usa os guards de autenticação e workspace e só corresponde no Electron. O cabeçalho próprio ocupa 104 px, incluindo a área de título. A barra de busca global não é exibida porque diálogos HTML ficariam atrás da superfície nativa.

O processo principal cria uma WebContentsView independente dentro da janela do Lorekit. A escolha permite usar uma partição Chromium em memória separada, interceptar rede e downloads e destruir o renderer ao sair. O protocolo padrão seguro `lorekit-map://editor/` só existe nessa sessão e lê o ASAR local. O editor usa sandbox, isolamento de contexto, webSecurity e nenhum preload. O preload do Lorekit só acrescenta o comando de visibilidade booleano. O main confere janela, frame, origem e rota de abertura. Não há postMessage ou acesso do editor ao banco.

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

Para atualizar, revise o diff upstream e a origem dos assets, altere rev no script e a referência neste documento, confira os patches e rode novamente o build e os testes. Versione o ASAR e os avisos juntos. SHA-256 do artefato testado: `AC3BA9CACFAF26754E13E8EA7C16CA4206DB8AD1F46540AB4F1BAE476A0F623B`.

## Validação em Windows x64

Com Electron 37.3.1, remova a variável ELECTRON_RUN_AS_NODE da sessão de teste caso a IDE a tenha configurado. Os testes de navegação usam o Playwright instalado no checkout acima e perfis separados em dist_electron/cartography-check.

```powershell
npm run build:frontend
npm run test:cartography
# Com npm run run:frontend em outro terminal na porta 4401
node cartography/packaged-test.cjs --dev
# Distribuição local sem publicação
node_modules/.bin/electron-builder.cmd --win --dir --publish never --config.directories.output=dist_electron/cartography-check --config.win.signAndEditExecutable=false
node cartography/packaged-test.cjs
```

| Cenário | Resultado |
| --- | --- |
| Build Angular | Passou com avisos de orçamento CSS e CommonJS |
| Electron isolado com emulação offline | Dois ciclos de geração, edição de população, descarte do renderer e limpeza de armazenamento |
| Segurança | Rejeição de frame e tipo inválidos, requisição externa bloqueada, APIs Node e preload ausentes |
| Desenvolvimento com Angular local | Abertura pela barra lateral, geração e retorno ao workspace |
| Windows win-unpacked com DNS externo e proxy bloqueados | Abertura, geração e fechamento pela interface |

A validação cobre o pacote em pasta. Não incluiu instalador assinado, outros sistemas operacionais ou todos os editores do Azgaar. Controles upstream para nuvem, downloads, assistente e fórmulas personalizadas ainda podem aparecer sem funcionar. Não há suporte a importação externa ou persistência. No Marco 002, integrar temas e ocultar ações indisponíveis sem mudar o estilo artístico dos mapas.
