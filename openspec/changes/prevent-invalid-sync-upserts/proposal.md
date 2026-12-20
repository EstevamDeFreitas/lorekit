## Why

Um upsert de Relationship sem payload provocou HTTP 400 em um lote de 100 operações. A fila registrou 1.780 tentativas e exigiu intervenção manual no SQLite. A causa da ausência do registro original ainda precisa ser reproduzida.

## What Changes

- Validar upserts na captura e antes do push, inclusive em filas antigas.
- Preservar operações inválidas separadamente e continuar o envio das válidas.
- Recuperar dados locais verificáveis e sinalizar situações ambíguas sem excluir dados remotos.

## Capabilities

### New Capabilities
- `sync-outbox-integrity` — prevenção, isolamento e recuperação de upserts inválidos.

### Modified Capabilities

## Impact

SyncEngineService, migrações SQLite e testes do cliente. Manter protocolo v2, validação da API e semântica de delete.

## Publicação

Publicar apenas o frontend, incluindo a atualização do aplicativo desktop. O cliente aplica a migração local do SQLite automaticamente. O backend atual já suporta o protocolo v2 e dispensa nova publicação.
