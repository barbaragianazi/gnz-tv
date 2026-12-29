# Checklist de testes da PoC

Marque com `x` o que passou. Se falhar, anote o que aconteceu e o nome da foto do diagnóstico.

## Na TV LG 50NANO77SRA (somente manual)

Data: ____  Motor (linha do diagnóstico): ____  Viewport: ____

### Reprodução
- [x] O endereço sem `?modo=tv` abre direto na interface de TV
- [x] O vídeo começa sozinho, **no meio**, no ponto da programação
- [x] Há som, ou aparece o balão Ativar som no botão de som, e ele funciona
- [ ] Pausar e Reproduzir
- [ ] Canal + e Canal −
- [ ] Próximo e Vídeo anterior começam do zero e mostram "Sob demanda"
- [ ] Voltar à programação mostra "No ar" no ponto certo
- [ ] Ao terminar um vídeo, o próximo começa sozinho
- [ ] Funciona por 30 minutos sem travar

### Setas e botões
- [ ] As setas chegam a todos os botões, abas e programas
- [ ] Dá para entender cada ícone, e o nome aparece embaixo do ícone em foco
- [ ] A seta para a esquerda, a partir do primeiro item, chega ao menu de ícones
- [ ] Só a linha em uso mostra os textos e o bloco verde; as outras ficam só com as miniaturas
- [ ] Trocar de linha, com as setas ou o ponteiro, é rápido e não engasga
- [ ] As capas aparecem nítidas e a navegação entre elas não engasga
- [ ] Escolher um canal ou programa no guia abre o vídeo em tela cheia
- [ ] Por categoria: a programação alterna os canais da categoria, e Canal + / − troca de categoria
- [ ] Ao trocar de canal, o nome aparece grande antes de o vídeo abrir
- [ ] Os canais importados mostram a foto do YouTube
- [ ] O item em foco é visível do sofá
- [ ] OK aciona o item em foco
- [x] Voltar, em Canais, retorna a Assistir (keyCode registrado: ____)
- [ ] Voltar, em Assistir: o que acontece? ____
- [ ] Canal + e Canal − **do controle** trocam o canal (se não, algum keyCode aparece no diagnóstico? ____)

### Ponteiro e roda
- [ ] O foco acompanha o ponteiro
- [ ] Ao passar do ponteiro para as setas, o foco continua do mesmo item
- [ ] Após clicar no vídeo, as setas voltam a funcionar em cerca de 1 segundo
- [ ] Testes, área 1: wheel ____ scroll ____
- [ ] Testes, área 2: wheel ____ scroll ____
- [ ] Testes, área 3: wheel ____ scroll ____
- [x] A roda move o guia na horizontal
- [ ] No computador, clicar e arrastar na régua de tracinhos à direita rola a página; ela fica sobre os cards, mas nunca sobre o vídeo
- [ ] No computador, clicar e arrastar os cards move o guia na horizontal, sem abrir vídeo
- [x] Sobre os nomes dos canais, a roda rola na vertical (cadastre 3 ou mais canais antes)

### Modo imersivo e tela cheia
- [ ] A interface some após 5 segundos sem interação
- [ ] A barra do navegador some na primeira tecla
- [ ] Setas e OK trazem a interface de volta em tela cheia (falhou no 1º teste; corrigido, reconferir)
- [ ] A primeira tecla só traz a interface de volta
- [ ] O ponteiro na borda da tela traz a interface de volta
- [ ] O ponteiro sobre o vídeo traz a interface de volta? (sim / não) ____
- [ ] `cursorStateChange` aparece no diagnóstico? (sim / não) ____
- [ ] Não recolhe em Canais nem em Ajustes
- [ ] Tela cheia: o vídeo ocupa a tela toda, sem borda visível
- [ ] Tela cheia entra e sai

### Busca
- [ ] Abrir Buscar já mostra o teclado da TV
- [ ] O microfone **do controle** escreve no campo (sim / não) ____
- [ ] O microfone **do teclado da TV** escreve no campo (sim / não) ____
- [ ] Depois de falar, os resultados aparecem sozinhos (no diagnóstico, linha `busca`: ____)
- [ ] Seta para baixo chega aos resultados, e OK abre o vídeo em tela cheia

### Cadastro
- [ ] O teclado virtual abre e permite salvar um canal
- [ ] O canal continua lá após fechar e abrir o navegador

## No computador, em uso normal
- [ ] Buscar: o microfone verde escreve o que foi dito, e o som do vídeo volta depois
- [ ] O vídeo começa no ponto da programação
- [ ] Som, tela cheia e controles do player do YouTube
- [ ] Gerenciar canais sem interromper o vídeo
- [ ] Em Canais e em Ajustes, o botão Tela cheia abre o vídeo, e Esc volta para a mesma seção
- [ ] Canais: cada cartão mostra a capa e a foto do canal
- [ ] O guia aparece sem rolar a página, e nada cobre o vídeo

## Importação de vídeos (com a chave configurada)
- [ ] Um canal com link @ salva e mostra os vídeos reais
- [ ] Um canal já cadastrado troca os vídeos simulados pelos reais
- [ ] Não aparecem Shorts nem lives (anote exceções: ____)
- [ ] Um link de canal inexistente mostra um aviso claro
- [ ] Funciona também no site publicado

## No celular
- [ ] Buscar: o microfone verde pede permissão e escreve o que foi dito (só no site publicado)
- [ ] Colar o link de um canal e salvar
- [ ] Editar e excluir
- [ ] Reprodução, com a tela em pé e deitada
- [ ] Tela cheia deita o vídeo, e o ✕ sai (aparelho: ____)
- [ ] O teclado não esconde o botão Salvar canal

## Verificado de forma automatizada (Windows)

`npm test` cobre programação, modos, erros, links, cadastro, foco, roda e temporizador. A interface foi testada no Chrome 159 e no Chromium 94, com eventos simulados. Isso **não** equivale a um teste no webOS.
- [ ] O ícone da GNZ.TV aparece na aba e ao adicionar o site à tela inicial
