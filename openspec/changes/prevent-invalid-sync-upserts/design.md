## Context

A captura transfere _SyncDirty para _SyncOutbox mesmo quando localPayload retorna null. O push omite o campo nulo ou substitui falhas de leitura por um objeto vazio. O servidor valida o lote inteiro.

## Goals / Non-Goals

Garantir progresso offline e após atualização, preservar evidências e manter o contrato atual. Ficam fora do escopo a exclusão automática na nuvem e mudanças de API.

## Decisions

1. Reproduzir a sequência de criação e remoção de Relationship, incluindo substituição e cascata. Conferir gatilhos e relógios antes de atribuir a causa.
2. Compartilhar entre captura e envio uma validação pelo registro de entidades. Recusar JSON ilegível, null, arrays, escalares, objeto vazio e chave divergente. Preservar delete explícito.
3. Criar _SyncQuarantine por migração aditiva. Transferir a linha original e o motivo na mesma transação que retira a pendência inválida. Deduplicar por operação ou alteração de origem. Preservar edições posteriores em _SyncDirty. Persistir antes da rede e reverter em falha.
4. Reconstruir apenas se attempts for zero, chave, versão e changeId local coincidirem e não houver conflito ou edição posterior. Tentativas anteriores tornam incerta a reutilização do operationId com dados diferentes.
5. Examinar lotes até reunir até 100 válidos ou esgotar a fila. Incrementar tentativas apenas dos enviados. Permitir pull e novas alterações independentes. Informar quantidade e motivo no diagnóstico existente sem expor conteúdo.

## Risks / Trade-offs

A ausência de versão local não prova ausência remota. No incidente, manter a pendência isolada até reconciliação confirmada. Evitar que pull aplique dados sobre uma edição local pendente da mesma entidade, preservando a mudança remota pelo fluxo de conflitos. A quarentena pode crescer, portanto deduplicar e testar reinícios. Em rollback preservar a tabela para recuperação.
