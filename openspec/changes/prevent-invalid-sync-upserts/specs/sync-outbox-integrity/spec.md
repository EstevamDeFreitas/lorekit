## Purpose

Garantir que o cliente sincronize alterações válidas mesmo quando outra operação esteja incompleta.

## ADDED Requirements

### Requirement: Captura segura
O cliente SHALL exigir um objeto com a chave da entidade correspondente para cada upsert.

#### Scenario: Registro ausente
- **WHEN** a captura encontra um upsert sem linha local
- **THEN** preserva a pendência para diagnóstico fora da fila de envio sem gerar delete

#### Scenario: Exclusão explícita
- **WHEN** a alteração é delete sem payload
- **THEN** o cliente mantém o envio normal

### Requirement: Recuperação da fila
O cliente SHALL isolar operações inválidas antes do push e preservar a ordem das válidas.

#### Scenario: Lote legado
- **WHEN** o oitavo item de 100 é um upsert sem payload e os demais são válidos
- **THEN** o cliente envia os 99 válidos e registra o item inválido uma única vez mesmo após reiniciar

#### Scenario: Fila inteiramente inválida
- **WHEN** nenhum item pode ser enviado
- **THEN** o cliente encerra o push sem requisição vazia ou repetição contínua e informa a pendência

#### Scenario: Reconstrução verificável
- **WHEN** a linha local corresponde à mesma alteração sem edição posterior e a operação nunca foi tentada
- **THEN** o cliente recupera o objeto e o envia uma única vez no lote

#### Scenario: Estado incerto
- **WHEN** falta a linha local ou há dúvida sobre envio anterior
- **THEN** o cliente preserva o diagnóstico sem presumir ausência remota nem sobrescrever alterações mais novas
