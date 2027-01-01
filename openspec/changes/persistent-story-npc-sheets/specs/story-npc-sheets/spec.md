## Purpose

Permitir que um PNJ reapareça na história com estado próprio e que seu criador controle as informações reveladas ao grupo.

## ADDED Requirements

### Requirement: Identidade persistente por história

O sistema MUST distinguir importar um arquétipo de adicionar um PNJ existente da mesma história, preservando estado e histórico.

#### Scenario: Dois indivíduos do mesmo molde
- **WHEN** alguém importa duas vezes o mesmo arquétipo e personaliza um indivíduo
- **THEN** o outro indivíduo e o arquétipo permanecem intactos e alterações posteriores no molde não sobrescrevem as cópias

#### Scenario: Retorno em outra cena
- **WHEN** um PNJ sai de uma cena e retorna em outra da mesma história
- **THEN** mantém identidade, vida, resistência, condições, inventário, recursos, personalizações e visibilidade, sem alterar mensagens ou rolagens anteriores

#### Scenario: História diferente
- **WHEN** alguém tenta adicionar o indivíduo em outra história
- **THEN** o servidor rejeita o vínculo

#### Scenario: Migração do legado
- **WHEN** dois locutores antigos compartilham nome ou molde
- **THEN** cada presença preserva seu estado e histórico separadamente, inclusive após repetir a migração

### Requirement: Ficha compartilhada entre cena e gerenciador

O sistema MUST abrir a mesma ficha modal com cores, transparências, desfoque e cartões de vidro da ficha Ironpaw nas duas entradas.

#### Scenario: Acesso pela cena
- **WHEN** um participante consulta um PNJ no painel
- **THEN** Abrir ficha substitui Condições e resistências para PNJs e abre o modal sem sair do chat

#### Scenario: Gerenciador de Conteúdo
- **WHEN** o usuário alterna entre Arquétipos e PNJs de histórias e filtra por história
- **THEN** encontra os indivíduos autorizados inclusive fora de cena e vê na ficha as alterações feitas na história

### Requirement: Controle e personalização

O servidor MUST reservar edição, revelação e rolagens ao criador e aos editores delegados com acesso vigente. Somente o criador pode delegar, revogar ou excluir permanentemente o PNJ.

#### Scenario: Edição completa
- **WHEN** um editor autorizado abre Visão geral, Ações, Inventário ou Narrativa
- **THEN** pode personalizar nome, retrato, descrição, personalidade, motivações, segredos, notas, atributos, vida e resistência atuais e máximas, condições, resistências, fraquezas, ações, assinaturas, tags, modificadores, itens, equipamentos, moedas e recursos com valores atuais e máximos

#### Scenario: Participante sem delegação
- **WHEN** alguém com escrita na história mas sem delegação tenta editar vida, revelar um item ou rolar pelo PNJ
- **THEN** o servidor rejeita cada operação inclusive pelas rotas antigas

#### Scenario: Revogação
- **WHEN** o criador revoga um editor com a ficha aberta
- **THEN** o cliente descarta dados privados ao receber a atualização e o servidor recusa imediatamente novas operações privilegiadas

#### Scenario: Alterações simultâneas
- **WHEN** dois editores salvam a mesma versão
- **THEN** a segunda gravação recebe conflito e permite revisar o rascunho sem sobrescrever a primeira

### Requirement: Divulgação pública ou privada

O sistema MUST permitir alternar visibilidade por campo, seção ou registro e pré-visualizar a ficha pública. Dados privados devem ser omitidos pelo servidor.

#### Scenario: Primeiro acesso
- **WHEN** um participante sem delegação consulta um PNJ recém-importado
- **THEN** vê apenas nome, retrato e descrição física, inclusive no painel, sem indicação do arquétipo ou dos registros ocultos

#### Scenario: Descoberta de um objeto
- **WHEN** o responsável revela apenas uma chave
- **THEN** a prévia e os demais participantes veem a chave sem nomes, espaços ou contagens dos outros itens

#### Scenario: Novo segredo e ocultação
- **WHEN** o editor revela o inventário inteiro, adiciona uma carta e volta a ocultar a chave
- **THEN** a carta nasce privada e a chave desaparece das consultas públicas, eventos com dados, revisões exibidas e cache atualizado

### Requirement: Rolagem na cena

A ficha MUST usar as regras Ironpaw e os modificadores de tags do indivíduo para publicar resultados no chat da cena.

#### Scenario: Ação com modificador privado
- **WHEN** um editor confirma pela ficha uma rolagem com tag oculta
- **THEN** o servidor aplica o modificador e publica o resultado previsto pela prévia de divulgação sem revelar nomes, fórmula ou detalhes privados
