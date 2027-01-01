## 1. Identidade e migração

- [x] 1.1 Conciliar os contratos de Histórias e documentar quais testes de edição aberta e estado por cena devem ser substituídos em story-scene-tools.
- [x] 1.2 Criar persistência de indivíduo, presença, versão, editores e visibilidade. Testar integridade entre histórias e estabilidade do ID independente do tipo de locutor.
- [x] 1.3 Migrar PNJs antigos e testar duas execuções com homônimos, revisões incompletas e responsáveis ausentes, conferindo estado e histórico.

## 2. Servidor e sincronização

- [x] 2.1 Implementar importação, listagem, entrada e saída de cena. Testar duas cópias independentes e o retorno de uma delas em outra cena.
- [x] 2.2 Implementar edição versionada, delegação, revogação e exclusão. Testar conflitos, papéis e bloqueio das rotas antigas.
- [x] 2.3 Aplicar projeções públicas e privadas nas consultas, revisões, anexos, prévias e eventos. Inspecionar respostas com um item secreto e verificar ausência de metadados reveladores.
- [x] 2.4 Integrar rolagens Ironpaw e testar modificadores ocultos, resultado público e rejeição de tentativas sem autorização.
- [x] 2.5 Atualizar cache e sincronização. Testar revogação, reconexão, troca de conta e invalidação de versões antigas com dois clientes.

## 3. Interface

- [x] 3.1 Integrar abas e filtro no Gerenciador de Conteúdo e as duas operações de inclusão na cena. Verificar que reutilizar preserva o ID e importar gera outro.
- [x] 3.2 Abrir o mesmo modal Ironpaw nas duas entradas. Verificar estilo, foco, navegação por teclado, telas estreitas e manutenção do botão anterior para personagens.
- [x] 3.3 Implementar identidade, narrativa, atributos, valores máximos e atuais, condições e resistências. Conferir persistência e resolução de conflitos após reabrir.
- [x] 3.4 Implementar ações, assinaturas, tags e prévia de rolagem. Comparar o resultado no chat com as regras Ironpaw e verificar ausência de envio sem cena.
- [x] 3.5 Implementar inventário, equipamentos, moedas e recursos personalizados. Verificar quantidades após troca de cena.
- [x] 3.6 Adicionar delegação, controles de visibilidade e prévia pública. Comparar painel e ficha de um participante com a prévia após revelar e ocultar registros.

## 4. Integração e publicação

- [x] 4.1 Executar testes de frontend e backend e simular com duas contas a importação, descoberta de um item, revogação e retorno em outra cena. Registrar resultados.
- [x] 4.2 Ensaiar migração e reversão sem exposição de dados em cliente antigo. Conferir a seção Publicação com o diff final e validar a mudança no OpenSpec em modo estrito.

## Evidências da aplicação

- Frontend compilado. 45 testes passaram no ChromeHeadless nas suítes de ficha, página de Histórias, catálogo de PNJs e cache. Incluem navegação a 340 px, prévia, conflito e revogação.
- Backend compilado. 37 testes passaram nas sete suítes de Histórias e regras compartilhadas do Ironpaw. Foram exercitados criador e participante, sigilo de rolagem e exportação, descoberta e ocultação de item, retorno em outra cena, migração repetida e suspensão do serviço em banco isolado.
- Publicação conferida no diff. Aplicar a migração e publicar backend e frontend. Nenhuma publicação executada.
