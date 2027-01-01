## Context

A página de Histórias combina a revisão do locutor com storyNpcStates por cena. O servidor impede alterar o tipo ou a cena de um locutor. O catálogo Ironpaw pertence ao conteúdo local. Ver proposal.md para a motivação.

## Goals / Non-Goals

Manter uma identidade estável por indivíduo, com autorização uniforme em todas as leituras e escritas. Não incluir revelação seletiva, transferência de propriedade, conversão a personagem nem uma biblioteca adicional.

## Decisions

1. **Identidade e presença.** Criar no servidor um registro com ID estável, história, criador autenticado, versão, cópia da definição, estado, narrativa, inventário, recursos e visibilidade. Manter editores associados ao ID. Cada presença liga um locutor ao indivíduo da mesma história. Usar referências históricas imutáveis nas mensagens. Copiar uma ficha por cena exigiria conciliar divergências. Referenciar somente o molde local impediria uso após sua exclusão.
2. **Atualizações.** Validar vínculo à história, papel e versão em transação. Usar os mesmos cálculos Ironpaw para valores derivados e modificadores, com máximos personalizados explícitos. Ao detectar conflito, preservar o rascunho autorizado e solicitar revisão sobre o estado recente. Propagar a versão para todas as cenas e o gerenciador. Desativar a escrita antiga por cena para registros migrados.
3. **Privacidade.** Aplicar uma projeção no servidor por destinatário. Identificar registros por IDs estáveis. A ação coletiva altera os registros atuais e cada inclusão posterior começa privada. Usar a projeção pública na prévia. Eventos sinalizam invalidação sem conteúdo privado. Recarregar dados autorizados, substituir o cache por conta e história e descartar versões antigas ao reconectar, trocar de conta ou perder acesso. Evitar persistência offline da ficha privada. Filtrar também revisões, anexos, buscas, erros, recortes e resumos. Ocultar apenas no Angular deixaria os dados acessíveis na resposta.
4. **Rolagens.** Resolver ações e tags no servidor pela versão vigente e presença na cena. Quando detalhes forem privados, publicar somente o resultado com rótulo genérico, sem fórmula, modificadores ou nomes ocultos. Mostrar prévia do que será publicado. Manter o resultado histórico independente de futuras alterações.
5. **Interface.** Reutilizar um modal Angular nos dois pontos de entrada, avaliando form-overlay, app-button e app-icon-button. Usar a ficha Ironpaw como referência de materiais e hierarquia. Manter vida e resistência acessíveis ao navegar pelas abas. No gerenciador, consultar as histórias autorizadas e filtrar indivíduos sem duplicá-los no catálogo local. Exigir contexto de cena para enviar rolagens.
6. **Promoção futura.** Uma associação posterior entre ID persistente e personagem permitirá preservar locutores e revisões sem trocar seu tipo. Na futura promoção, o personagem pertencerá à conta que promover o PNJ. Nenhum botão ou processo de conversão nesta entrega.

## Risks / Trade-offs

- Divulgação anterior de dados → ocultar restringe consultas futuras. Não há como desfazer o que jogadores já viram ou copiaram.
- Duplicação no legado → preservar cada par cena e locutor separadamente, pois nome e molde não comprovam identidade.
- Regras concorrentes → ao integrar as mudanças de Histórias, reconciliar edição aberta e estado por cena de story-scene-tools com as novas permissões antes do arquivamento.

## Migration Plan

1. Adicionar estruturas e migrar de forma idempotente cada presença legada usando o publicador como criador, a revisão disponível e o estado salvo. Preservar referências históricas. Isolar registros sem responsável identificável para revisão, sem conceder acesso amplo.
2. Conferir contagens, vínculos, valores e projeções. Aplicar a proteção no backend inclusive para clientes antigos, invalidar caches incompatíveis e só então liberar o frontend.
3. Em reversão, suspender novas escritas e desabilitar a interface, conservando tabelas, versões e filtros de acesso até reconciliar os dados. Evitar restaurar endpoints que exponham fichas privadas.

## Verificação e operação

- Em `stories.service.spec.ts`, a regra de edição aberta de `story-scene-tools` dá lugar a testes de delegação, revogação e versão do indivíduo. Em `stories.http.spec.ts`, a rolagem do visitante é recusada e o resultado publicado pelo criador omite os modificadores. O teste da página verifica a abertura da ficha no lugar da edição direta.
- Aplicar `0009_story-npc-sheets.sql` pelo migrador do servidor. Locutores globais com estado antigo por cena geram presenças independentes para preservar os valores divergentes. Mensagens existentes mantêm suas referências. Conferir os vínculos antes de liberar a interface.
- Para uma reversão de emergência, iniciar o servidor com `STORIES_ENABLED=false`. Isso suspende Histórias por inteiro. Manter a migração e reativar somente uma versão que filtre informações privadas. O ensaio local usa PostgreSQL isolado e não altera dados de produção.
