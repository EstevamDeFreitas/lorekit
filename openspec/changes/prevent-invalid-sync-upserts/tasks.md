## 1. Reproduzir e prevenir

- [x] 1.1 Criar teste SQLite com Relationship removido e verificar gatilhos, cascatas e substituições.
- [x] 1.2 Implementar migração idempotente de quarentena e transferência atômica com teste de rollback.
- [x] 1.3 Validar objeto e identidade na captura e no push, preservando deletes.

## 2. Recuperar filas existentes

- [x] 2.1 Reconstruir alterações verificáveis e isolar casos incertos sem substituir edições posteriores.
- [x] 2.2 Garantir avanço entre lotes, contagem de tentativas correta e encerramento com fila inválida.
- [x] 2.3 Integrar diagnóstico e proteção contra sobrescrita no pull com o fluxo de conflitos.

## 3. Verificar

- [x] 3.1 Testar lote de 100 com falha no índice 7, primeira página inválida, JSON corrompido e chaves divergentes.
- [x] 3.2 Testar reinício, ausência de versão local, tentativas anteriores, nova edição e conflito remoto.
- [x] 3.3 Executar testes de sincronização e build do frontend e confirmar compatibilidade com protocolo v2.

## Evidências de validação

- 42 testes passaram no Chrome Headless, incluindo o contrato de push v2. Build do frontend concluído.
- A exclusão direta e a remoção em cascata produziram deletes. A substituição com o mesmo ID manteve o upsert válido.
- Alterar a chave primária diretamente via SQL antes da captura deixou a chave anterior pendente. A remoção com captura suprimida também reproduziu a ausência local. Esses testes demonstram mecanismos possíveis. A sequência original do incidente permanece desconhecida.
