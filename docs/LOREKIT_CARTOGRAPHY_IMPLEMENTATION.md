# LoreKit — Módulo de Cartografia
## Especificação técnica para implementação pelo Astra

**Status:** proposta para implementação incremental  
**Projeto:** LoreKit  
**Tecnologias de referência:** Angular 20, Tailwind CSS, Electron e SQLite  
**Motor cartográfico:** Azgaar's Fantasy Map Generator (FMG)  
**Princípio fundamental:** preservar o funcionamento offline-first do LoreKit.

---

## 1. Objetivo

Integrar o Azgaar ao LoreKit como um módulo nativo de cartografia, permitindo gerar, editar, salvar e relacionar mapas aos universos ficcionais e às entidades já cadastradas no sistema.

O usuário deve perceber a cartografia como uma extensão natural do LoreKit, não como um site externo aberto dentro da aplicação.

A integração deve aproveitar o motor de geração, os renderizadores e os editores do Azgaar, enquanto o LoreKit fornece a identidade visual, a navegação, a persistência e as relações com seu modelo de domínio.

### Requisitos fundamentais

- Gerar mapas proceduralmente e editar mapas existentes sem internet.
- Preservar, inicialmente, os editores e as funcionalidades existentes do Azgaar.
- Adaptar a interface cartográfica à identidade visual e aos temas do LoreKit.
- Salvar mapas por universo, com suporte a múltiplos mapas.
- Reabrir mapas diretamente pelo LoreKit, mantendo o estado editável.
- Permitir a vinculação de elementos cartográficos às entidades do mundo ficcional.
- Não tornar o domínio do LoreKit dependente da estrutura interna do Azgaar.
- Manter o motor atualizável, sem duplicar sua lógica de geração.

### Fora do escopo inicial

- Reescrever o motor cartográfico ou todos os editores em Angular.
- Criar um serviço remoto de mapas, exigir conta externa ou servidor.
- Sincronizar automaticamente toda a geografia com todas as entidades.
- Implementar continuidade geográfica entre mapas, globos 3D próprios ou simulação econômica.
- Implementar colaboração em tempo real.

Esses itens podem ser avaliados posteriormente, sem comprometer a primeira entrega.

## 2. Instruções para o Astra

Antes de implementar:

1. Leia os arquivos de instrução do repositório, incluindo `AGENTS.md`, caso existam.
2. Inspecione a estrutura atual do LoreKit, as convenções de código, o design system, o roteamento, os serviços de persistência, as migrações e a comunicação entre renderer e main process.
3. Identifique como são representados os universos, as entidades, as permissões, os anexos e a importação/exportação de dados.
4. Inspecione uma versão específica do Azgaar. Identifique os pontos reais de entrada para inicialização, geração, carregamento, serialização, exportação, editores, estilos e seleção de elementos.
5. Registre a versão ou commit upstream escolhido e as razões da escolha.
6. Apresente um plano de alteração dos arquivos compatível com o repositório existente e implemente primeiro o Marco 001.
7. Preserve os fluxos existentes do LoreKit. Evite refatorações gerais que não sejam necessárias para a integração.

Os nomes de arquivos, interfaces, tabelas e rotas deste documento são propostas conceituais. Adapte-os às convenções reais do projeto; não crie uma estrutura paralela se o LoreKit já tiver abstrações equivalentes.

Não presuma que as interfaces de integração descritas abaixo já existem no Azgaar. Elas representam a API que deverá ser criada pelo LoreKit sobre o motor.

## 3. Estratégia de integração

### Decisão recomendada

Utilizar um **fork controlado do Azgaar**, compilado como um módulo independente e distribuído junto ao LoreKit.

A primeira implementação utiliza a interface funcional do Azgaar, adaptada aos estilos do LoreKit. Com o tempo, substitui seletivamente os controles e painéis por componentes nativos, quando isso oferecer ganhos concretos de usabilidade.

### Diagrama

```mermaid
flowchart TD
    A[LoreKit Angular] --> B[Cartography Facade]
    B <-->|Comandos e eventos versionados| C[Cartography Bridge]
    C <--> D[Azgaar Fork local]
    D --> E[Geradores e estado cartográfico]
    D --> F[Renderizadores e editores]
    A <-->|IPC existente| G[Electron Main]
    G --> H[SQLite e armazenamento local]
```

### Responsabilidades

| Módulo | Responsabilidades |
| --- | --- |
| LoreKit Angular | Navegação, shell cartográfico, lista de mapas, entidades, temas e UX |
| Cartography Facade | API Angular agnóstica ao motor, ciclo de vida e estado da sessão |
| Cartography Bridge | Transporte, validação, tradução de contratos, comandos e eventos |
| Azgaar Fork | Geração, edição, renderização e serialização do estado cartográfico |
| Electron Main | Acesso ao disco, IPC autorizado, persistência e exportação |
| SQLite | Metadados, vínculos, revisões e integridade dos dados |

### Empacotamento do Azgaar

- Avaliar submódulo Git, subtree ou diretório vendorizado, conforme o padrão de distribuição do LoreKit.
- Fixar uma versão upstream reproduzível; não depender de `master` em tempo de execução.
- Manter as modificações do LoreKit pequenas, rastreáveis e separadas da lógica original.
- Incluir os assets locais necessários no pacote final: scripts, fontes, estilos e demais recursos.
- Auditar dependências ou funcionalidades que possam realizar chamadas externas; desabilitar ou tornar opcionais as integrações não necessárias, como armazenamento remoto.
- Incluir os avisos de licença do Azgaar e de suas dependências na distribuição.
- Documentar o processo de atualização do fork e de aplicação das alterações locais.
- Evitar empacotar uma segunda aplicação Electron inteira quando apenas o build web do Azgaar for necessário.

## 4. Organização de referência

Estrutura ilustrativa, a ser ajustada ao repositório real:

```text
lorekit/
├── src/
│   └── app/
│       └── features/
│           └── cartography/
│               ├── pages/
│               ├── components/
│               ├── services/
│               ├── models/
│               └── adapters/
├── vendor/
│   └── azgaar/
├── packages/
│   ├── cartography-contracts/
│   ├── cartography-bridge/
│   └── design-tokens/
└── electron/
    └── services/
        └── cartography/
```

Caso o LoreKit não use um monorepo, manter os contratos compartilhados em um local compatível com seu build atual. Não introduzir uma ferramenta de monorepo exclusivamente para esta funcionalidade.

## 5. Interface e identidade visual

### Modo de edição

A área cartográfica deve oferecer:

- Cabeçalho integrado à navegação existente do LoreKit.
- Nome do mapa e universo ao qual pertence.
- Ações de salvar, importar, exportar e acessar configurações.
- Canvas cartográfico ocupando a maior parte do espaço.
- Ferramentas do editor acessíveis em uma barra lateral ou painel preservado do Azgaar.
- Painel contextual de propriedades e vínculo com entidades, quando essa integração estiver disponível.
- Indicação de alterações não salvas, falhas de salvamento e carregamento.

```text
┌──────────────────────────────────────────────────────────────┐
│ LoreKit / Universo / Cartografia            [Salvar] [Exportar]│
├─────┬────────────────────────────────────┬───────────────────┤
│     │                                    │ Propriedades      │
│ 🖱   │                                    │                   │
│ ⛰   │           Mapa interativo         │ Elemento atual    │
│ ⚑   │           Azgaar FMG              │ Entidade vinculada│
│ ⌖   │                                    │ Camadas           │
│     │                                    │                   │
├─────┴────────────────────────────────────┴───────────────────┤
│ Estado do salvamento                         Motor Azgaar FMG │
└──────────────────────────────────────────────────────────────┘
```

A estrutura é um objetivo visual; não implica reimplementar todos os controles no primeiro marco.

### Temas

- Reutilizar os tokens reais do LoreKit: cores, espaçamentos, bordas, tipografia, ícones e estados de interação.
- Compartilhar os tokens por CSS ou por artefato gerado, sem acoplar o Azgaar ao runtime Angular.
- Como cor de referência, utilizar o rosa `#e11d48` já associado ao LoreKit, salvo se o design system atual definir outro token.
- Respeitar os modos claro/escuro e preferências existentes.
- Manter a alteração visual do editor separada dos estilos artísticos do mapa.
- Evitar sobrescritas CSS globais que alterem inadvertidamente as cores de países, rios, biomas ou outros elementos cartográficos.
- Conservar a usabilidade dos menus, tooltips, diálogos, foco de teclado e atalhos originais.

Exemplo de tokens, não substituindo os existentes:

```css
:root {
  --lk-primary: #e11d48;
  --lk-background: #09090b;
  --lk-surface: #18181b;
  --lk-border: #27272a;
  --lk-text: #fafafa;
  --lk-text-muted: #a1a1aa;
}
```

## 6. Hospedagem e segurança no Electron

### Abordagem inicial

Carregar o build local do Azgaar em uma superfície própria, preferencialmente um iframe servido por uma origem local controlada. Avaliar uma superfície isolada do Electron, como `WebContentsView`, somente se as necessidades de isolamento ou do editor justificarem a complexidade adicional.

O Marco 001 deve validar o funcionamento no ambiente de desenvolvimento e no pacote de distribuição.

### Requisitos

- Não utilizar a versão pública do Azgaar em um iframe remoto.
- Não habilitar Node.js no contexto do motor.
- Não desabilitar `webSecurity` para contornar problemas de integração.
- Manter isolamento de contexto e privilégios mínimos.
- Validar a origem, a identidade da janela remetente e o conteúdo das mensagens.
- Evitar depender de origens opacas ou de `postMessage(..., "*")`; definir uma origem local controlada de acordo com o transporte escolhido.
- Impedir que mapas importados executem scripts, naveguem para sites externos ou obtenham acesso ao IPC.
- Tratar nomes, notas, conteúdo gerado e SVG importado/exportado como dados não confiáveis; não inserir markup arbitrário no DOM principal.
- Manter o acesso ao disco exclusivamente na camada privilegiada do LoreKit, pelos mecanismos IPC existentes e autorizados.
- Restringir permissões por universo e usuário conforme as regras já existentes.
- Testar fechamento e reabertura do editor sem processos, listeners ou instâncias abandonadas.

A implementação precisa considerar os requisitos reais do motor para workers, assets, downloads e diálogos locais antes de definir a política de sandbox/CSP.

## 7. Contrato cartográfico

O LoreKit deve conhecer uma abstração do motor. Toda transformação entre os modelos internos do Azgaar e os modelos do LoreKit ficará em seu adaptador.

Exemplo de interface TypeScript:

```typescript
type FeatureKind =
  | 'state'
  | 'province'
  | 'burg'
  | 'culture'
  | 'religion'
  | 'marker'
  | 'region'
  | 'route'
  | 'river';

interface MapFeatureRef {
  kind: FeatureKind;
  engineId: string;
  stableId?: string;
}

interface MapFeature {
  ref: MapFeatureRef;
  name: string;
  position?: { x: number; y: number };
}

interface GenerationOptions {
  seed?: string;
  width?: number;
  height?: number;
  preset?: string;
}

interface CartographyEngine {
  initialize(): Promise<void>;
  generate(options: GenerationOptions): Promise<void>;
  load(data: Uint8Array): Promise<void>;
  serialize(): Promise<Uint8Array>;

  getFeatures(kind?: FeatureKind): Promise<MapFeature[]>;
  selectFeature(ref: MapFeatureRef): Promise<void>;

  setLayerVisibility(
    layer: string,
    visible: boolean
  ): Promise<void>;

  setTheme(tokens: Record<string, string>): Promise<void>;

  dispose(): Promise<void>;
}
```

Os tipos e recursos disponíveis devem ser confirmados na versão upstream escolhida. Não exponha funcionalidades no contrato sem implementação correspondente.

### Transporte de comandos e eventos

```typescript
interface BridgeRequest {
  protocolVersion: 1;
  requestId: string;
  sessionId: string;
  command: string;
  payload: unknown;
}

type BridgeResponse =
  | {
      protocolVersion: 1;
      requestId: string;
      sessionId: string;
      ok: true;
      result: unknown;
    }
  | {
      protocolVersion: 1;
      requestId: string;
      sessionId: string;
      ok: false;
      error: { code: string; message: string };
    };

interface BridgeEvent {
  protocolVersion: 1;
  sessionId: string;
  type: string;
  payload: unknown;
}
```

Adotar schemas ou discriminated unions concretas para validar cada comando e evento. Não usar `unknown` ou `string` como autorização genérica.

Comandos pretendidos:

| Comando | Função |
| --- | --- |
| `engine.initialize` | Inicializar a sessão e informar capacidades |
| `map.generate` | Gerar novo mapa |
| `map.load` | Carregar dados editáveis |
| `map.serialize` | Obter dados atuais do mapa |
| `map.export` | Obter SVG, imagem ou dados, conforme capacidades |
| `feature.list` | Consultar elementos cartográficos |
| `feature.select` | Selecionar e localizar um elemento |
| `layer.setVisibility` | Alterar visibilidade de camada |
| `theme.apply` | Aplicar identidade visual do editor |

Eventos pretendidos:

- `engine.ready`
- `map.loaded`
- `map.changed`
- `feature.selected`
- `feature.created`
- `feature.updated`
- `feature.deleted`
- `engine.error`

### Ciclo de vida

1. LoreKit abre uma sessão identificada por ID.
2. Motor anuncia prontidão, versão do protocolo e capacidades disponíveis.
3. Facade carrega o mapa ou inicia a geração.
4. Motor publica alterações e seleções relevantes.
5. LoreKit solicita serialização em salvamentos explícitos ou autosaves quando suportados.
6. Ao fechar, LoreKit verifica alterações pendentes e encerra a sessão.
7. Respostas atrasadas de sessões antigas são descartadas.

Prever timeout, erros tipados, cancelamento quando suportado e correlação por `requestId`. Não enviar o mapa inteiro em cada alteração: usar notificações leves e serializar apenas quando necessário.

## 8. Persistência e versionamento

### Fonte de verdade

- **Azgaar:** estado geográfico e cartográfico, arquivo editável e estilos do mapa.
- **LoreKit:** metadados, associação ao universo, entidades, vínculos, permissões e histórico.

Preservar o formato nativo `.map` preferencialmente sem transformações específicas do LoreKit. JSON, GeoJSON, SVG e imagens são formatos auxiliares de consulta/exportação, não substitutos do arquivo editável.

### Modelo de domínio proposto

| Entidade | Campos conceituais |
| --- | --- |
| Map | Id, WorldId, Name, Description, Engine, EngineVersion, Seed, CurrentRevisionId, CreatedAt, UpdatedAt |
| MapRevision | Id, MapId, RevisionNumber, EngineVersion, ContentRef, ContentHash, CreatedAt, Description |
| MapEntityLink | Id, MapId, EntityId, FeatureKind, StableFeatureId, EngineFeatureId, Status, CreatedAt, UpdatedAt |

- Usar o padrão de IDs, datas, soft delete, auditoria e relacionamentos já existente no LoreKit.
- Reutilizar o tipo de referência às entidades do LoreKit; caso os IDs sejam específicos por tabela, representar também o tipo da entidade e validar sua existência.
- Garantir que mapa e entidade pertençam ao mesmo universo e respeitem o escopo de acesso.
- Permitir múltiplos mapas por universo e múltiplos vínculos por entidade.
- Evitar vínculos duplicados para a mesma entidade e o mesmo elemento.
- Tratar `MapRevision` como revisão imutável.
- Manter o mecanismo de salvamento atual do projeto sempre que ele já suportar arquivos ou anexos.

### Armazenamento do conteúdo

Decidir após inspeção do projeto entre BLOB no SQLite ou arquivos gerenciados localmente com referência e hash no SQLite. Não manter duas cópias autoritativas.

Se o conteúdo for armazenado como arquivo:

- Escrever em arquivo temporário e concluir por operação de rename/finalização apropriada.
- Gravar a referência e o hash e atualizar a revisão corrente em transação.
- Tratar o intervalo entre a gravação do arquivo e a transação do banco, por exemplo, com limpeza/reconciliação de arquivos órfãos.
- Não substituir a última revisão válida se o salvamento falhar.
- Utilizar referências relativas controladas pelo aplicativo, não caminhos arbitrários vindos do editor.

Se for BLOB, utilizar a transação do banco e considerar tamanho/performance antes de consolidar a decisão.

### Salvamentos e importações

- Salvar ao criar, ao solicitar manualmente e por autosave com debounce quando seguro.
- Não criar revisões idênticas: utilizar hash ou mecanismo equivalente.
- Definir política de retenção para autosaves separadamente das revisões explícitas.
- Preservar versões anteriores antes de atualizar o motor ou regenerar mapas.
- Ao importar mapas, validar tamanho, compatibilidade e formato. Mostrar erro recuperável para versões incompatíveis.
- Não confiar na seed para reconstruir um mapa editado ou assegurar reprodução entre versões diferentes do motor.
- A decisão de regenerar deve preservar o mapa original ou exigir confirmação clara, sobretudo quando existirem vínculos.
- Integrar a cartografia ao formato de importação/exportação do universo existente; versionar a evolução do formato, mantendo leitura de exportações anteriores.
- Garantir que a exclusão de um mapa não exclua as entidades ficcionais vinculadas.

## 9. Integração com entidades do LoreKit

### Correspondência semântica inicial

| Elemento Azgaar | Entidade LoreKit sugerida |
| --- | --- |
| Estado | Organização, facção ou localização territorial |
| Província/região | Localização |
| Burg (assentamento) | Localização |
| Cultura | Cultura |
| Religião | Religião |
| Marcador | Localização, personagem, item, evento, documento etc. |
| Rota/rio | Localização ou outro tipo suportado pelo modelo |

A lista deve refletir o modelo existente. Não criar novas categorias de domínio apenas porque o motor possui um elemento equivalente.

### Fluxo de vinculação

1. Usuário seleciona um elemento no mapa.
2. O bridge publica a referência cartográfica e os dados de apresentação.
3. LoreKit consulta vínculos existentes no universo atual.
4. Painel contextual exibe a entidade vinculada ou permite pesquisar e selecionar uma entidade.
5. O usuário pode vincular uma existente, desvincular ou, futuramente, criar uma entidade a partir do elemento.
6. LoreKit persiste o vínculo e oferece navegação para o registro da entidade.

Também deve ser possível navegar de uma entidade para o mapa que a representa, selecionando o elemento correspondente.

### Identidade estável dos elementos

IDs numéricos ou índices internos do Azgaar não devem ser tratados como identificadores globais permanentes.

- Adotar IDs estáveis próprios do adaptador, escopados por mapa e tipo de elemento, quando a estrutura do motor permitir preservá-los com segurança.
- Guardar a associação entre ID estável e ID interno, junto com o estado/revisão do mapa.
- Caso o motor não ofereça estabilidade entre regenerações ou mudanças estruturais, manter o vínculo marcado como pendente, órfão ou inválido. Não atribuir automaticamente outra entidade só porque o ID foi reutilizado.
- Validar e reconciliar vínculos ao importar, regenerar, excluir elementos ou trocar a revisão.
- Guardar metadados úteis para propor reconciliações (tipo, nome e posição), mas exigir confirmação quando houver ambiguidade.
- Testar que editar nomes, salvar, reabrir e trocar revisões não causa vinculação silenciosa a elementos errados.

### Política de sincronização

Na primeira versão, a vinculação é uma relação, não uma sincronização bidirecional automática.

- Editar uma descrição do LoreKit não deve sobrescrever automaticamente o mapa.
- Renomear uma cidade no mapa não deve renomear silenciosamente a entidade.
- Importar elementos como entidades, se implementado, deve apresentar revisão das alterações propostas.
- Operações destrutivas e conflitos devem ser explícitos.
- Evitar loops de atualização entre eventos do motor e mudanças no domínio.

## 10. Marcos de implementação

### Marco 001 — Fundação e execução offline

**Entregas**

- Seleção de versão e configuração reproduzível do fork do Azgaar.
- Build local integrado à aplicação, sem depender da URL pública.
- Novo ponto de acesso ao módulo cartográfico seguindo o roteamento do LoreKit.
- Inicialização do motor em uma superfície local isolada.
- Prova de conceito: abrir o motor, gerar mapa, editar e fechar a sessão.
- Inclusão de licenças, documentação de build e procedimento de atualização upstream.

**Critérios de aceite**

- [ ] LoreKit continua compilando e inicializando sem regressões.
- [ ] Editor abre na própria aplicação.
- [ ] Mapa pode ser gerado e editado sem internet.
- [ ] Recursos necessários funcionam no build empacotado, não apenas em desenvolvimento.
- [ ] Não há acesso direto do motor ao sistema de arquivos ou IPC privilegiado.
- [ ] Fechar e reabrir o editor não duplica listeners ou instâncias.
- [ ] Versão upstream e alterações locais são rastreáveis.
- [ ] Registrar decisões técnicas e bloqueios encontrados.

### Marco 002 — Identidade visual

- Aplicar temas do LoreKit ao Azgaar.
- Integrar cabeçalho, navegação e controles principais.
- Harmonizar menus, botões, diálogos, inputs, ícones e estados de interação.
- Preservar o estilo artístico independente do mapa.

**Aceite:** editor visualmente consistente com o LoreKit, sem perder acesso aos editores e sem quebrar funcionalidades existentes.

### Marco 003 — Gestão de mapas

- Criar entidades/migrações de persistência compatíveis com o projeto.
- Implementar lista de mapas por universo, criação, renomeação, edição e exclusão.
- Implementar o subconjunto do bridge necessário a init/load/serialize e ao estado de alterações pendentes.
- Salvar e reabrir o arquivo editável; suportar importação de `.map`.
- Tratar falhas, mapas corrompidos e versões incompatíveis.

**Aceite:** dois ou mais mapas podem ser criados no mesmo universo, salvos, fechados e reabertos com os dados editáveis preservados.

### Marco 004 — Bridge cartográfico completo

- Consolidar os contratos versionados de comandos, respostas e eventos.
- Implementar seleção de elementos, consulta, camadas, temas e capacidades do motor.
- Normalizar estados de sessão, erros, timeouts e descarte de respostas antigas.
- Manter as dependências internas do Azgaar encapsuladas no adaptador.

**Aceite:** Angular consegue comandar as operações suportadas e reagir a seleções/alterações sem acessar diretamente estruturas internas do motor.

### Marco 005 — Vínculos com entidades

- Implementar persistência dos vínculos e o painel contextual.
- Pesquisa e seleção de entidades existentes, restritas ao universo.
- Navegação bidirecional entre mapa e entidade.
- Estratégia de identidade estável, detecção de referências inválidas e reconciliação.

**Aceite:** vínculo criado em uma cidade permanece correto após edição e reabertura; exclusão ou regeneração não produz vínculos silenciosamente incorretos.

### Marco 006 — Revisões e exportações

- Histórico de revisões manuais e recuperação do último estado válido.
- Autosave conforme política documentada.
- Exportação editável e visual, além dos formatos de dados realmente suportados.
- Integração com backup/importação/exportação do universo.
- Compatibilidade de revisão e migrações em upgrades do motor.

**Aceite:** mapa pode ser restaurado de uma revisão anterior sem destruir sua versão atual; um universo exportado e reimportado preserva mapas e vínculos válidos.

### Marco 007 — Evolução da experiência (opcional)

- Migrar seletivamente painéis e ações do Azgaar para componentes Angular.
- Introduzir visualização simplificada sem ferramentas de edição quando útil.
- Avaliar mapas históricos associados à timeline do LoreKit e revisões cartográficas datadas.
- Avaliar mapas regionais e importação assistida de elementos como novas entidades.

Este marco não é pré-requisito para entregar a funcionalidade principal.

## 11. Plano de testes

| Cenário | Verificação |
| --- | --- |
| Geração offline | Motor gera mapa com rede desativada |
| Round-trip | Gerar, editar, salvar, fechar e abrir preserva conteúdo |
| Múltiplos mapas | Sessões, alterações pendentes e dados não vazam entre mapas |
| Atualização de tema | Editor responde ao tema sem alterar os estilos cartográficos |
| Falha de salvamento | Último mapa válido continua disponível |
| Arquivo inválido | Importação falha com mensagem útil, sem destruir dados |
| Eventos inválidos | Bridge rejeita origem, payload, comandos e sessões inválidos |
| Vínculo persistente | Elemento correto permanece vinculado após salvar/reabrir |
| Regeneração | Referências instáveis são identificadas, não reutilizadas silenciosamente |
| Exclusão | Excluir mapa ou elemento não elimina entidades ficcionais indevidamente |
| Isolamento | Mapas e entidades de universos diferentes não se vinculam sem autorização |
| Exportação local | Arquivo produzido abre ou pode ser importado conforme formato |
| Distribuição | Aplicativo empacotado funciona em ambiente sem dependência do ambiente dev |

Adicionar testes unitários para contratos e persistência, testes de integração para lifecycle/bridge e testes de ponta a ponta para os fluxos principais, utilizando as ferramentas já adotadas no LoreKit.

Registrar a matriz de compatibilidade e limitações observadas durante a implementação.

## 12. Definition of Done

Uma entrega incremental deve:

- Compilar com os comandos existentes do repositório.
- Passar nos testes relevantes, sem introduzir regressões conhecidas.
- Documentar decisões, dependências, licenças e limitações.
- Incluir migrações e testes quando alterar a persistência.
- Manter funcionamento offline e não ampliar privilégios do renderer.
- Ser verificável pelos critérios de aceite do marco correspondente.
- Informar quais arquivos foram alterados, como testar e qual é o próximo passo.

Não declarar concluído um marco quando apenas existir um mock visual, o código não tiver sido testado ou o motor ainda depender de recursos externos indisponíveis offline.

## 13. Referências upstream

- Repositório: https://github.com/Azgaar/Fantasy-Map-Generator
- Licença: https://github.com/Azgaar/Fantasy-Map-Generator/blob/master/LICENSE
- Contexto técnico: https://github.com/Azgaar/Fantasy-Map-Generator/blob/master/CONTEXT.md
- Base de conhecimento: https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Knowledge-Base

O Azgaar é distribuído sob licença MIT. Preservar os avisos exigidos pela licença e verificar as licenças de dependências e assets incorporados. Sua arquitetura está em evolução; os caminhos e APIs reais devem ser confirmados no commit selecionado.

---

## Ordem de trabalho inicial

Astra, comece pelo **Marco 001**. Dê prioridade à prova de viabilidade da integração offline e ao isolamento do motor. Não tente implementar toda a arquitetura em um único ciclo.

Ao concluir, apresente:

1. Diagnóstico da arquitetura atual do LoreKit e da versão selecionada do Azgaar.
2. Estratégia efetivamente adotada para incorporar, atualizar e hospedar o motor.
3. Lista de arquivos modificados e decisões tomadas.
4. Resultado do build e dos testes, incluindo o teste offline.
5. Limitações ou problemas encontrados e recomendação para o Marco 002.

A prioridade é obter um motor funcional dentro do LoreKit, com uma fronteira de integração limpa, antes de expandir o escopo.
