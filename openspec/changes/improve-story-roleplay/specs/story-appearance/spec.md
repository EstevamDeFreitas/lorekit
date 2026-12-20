# Spec Delta

## Purpose

Dar identidade visual a histórias, cenas e rolagens e permitir que o fundo do chat seja escolhido de forma explícita.

## ADDED Requirements

### Requirement: Identidade visual da história e da cena

A configuração da história MUST aceitar uma cor principal e uma imagem de fundo restrita à lateral. Cada cena MUST aceitar uma cor opcional que prevalece sobre o destaque da história enquanto ativa.

#### Scenario: Alternar entre cenas
- **WHEN** o leitor passa de uma cena com cor própria para uma cena sem cor
- **THEN** o destaque retorna à cor principal e a imagem lateral continua restrita à lateral

### Requirement: Fundo do chat por imagem marcada

Cada imagem no compositor MUST oferecer a opção Usar como fundo, desmarcada por padrão. O fundo do chat MUST ser definido apenas por imagens marcadas, conforme a posição do leitor no histórico da cena.

#### Scenario: Primeira imagem explicitamente marcada
- **WHEN** o leitor passa por imagens antigas ou novas sem marcação e alcança uma imagem marcada
- **THEN** as imagens sem marcação aparecem somente nas mensagens e o fundo passa a usar a imagem marcada no ponto correspondente da leitura

#### Scenario: Várias imagens na mesma mensagem
- **WHEN** uma mensagem contém várias imagens marcadas
- **THEN** a última imagem marcada na ordem dos anexos define o fundo a partir dessa mensagem

### Requirement: Padrões visuais e ações da história

O modal de locutor, o painel e os registros de rolagem, o editor e os comboboxes da história MUST usar o padrão de transparência aplicável do Lorekit. As rolagens de personagem MUST refletir a cor publicada do personagem. Disponibilizar personagem ou PNJ MUST ser visível na lateral, com o destaque primário de Enviar, assim como a confirmação de rolagem.

#### Scenario: Publicar e rolar por um personagem
- **WHEN** o participante abre a gestão de locutores e depois rola por um personagem com cor personalizada
- **THEN** encontra a ação Disponibilizar em destaque, vê superfícies translúcidas legíveis durante a edição e identifica a cor do personagem no painel e no resultado publicado
