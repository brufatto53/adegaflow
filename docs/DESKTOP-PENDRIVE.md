# AdegaFlow — Manual do Aplicativo Desktop & Uso em Pendrive (Windows)

Este documento fornece as instruções completas para instalação, transporte em pendrive, configuração de banco de dados e operação em múltiplos computadores da loja para o **AdegaFlow Desktop** no **Windows 10 e Windows 11 (64-bit)**.

---

## 1. Visão Geral do Aplicativo

O **AdegaFlow Desktop** transforma todo o ecossistema do AdegaFlow em um aplicativo nativo para Windows:
- **Janela Própria e Ícone Exclusivo**: Identidade visual premium preta e dourada (`assets/icon.ico`) com atalhos nativos de balcão.
- **100% Independente**: Não requer que o proprietário ou operador instale Node.js, Python, MongoDB ou ferramentas de desenvolvimento. O pacote já contém o runtime e o banco de dados embutidos.
- **Sem Perda de Dados**: O banco de dados local utiliza o engine oficial do MongoDB 7.0 persistido em disco físico, garantindo consistência total de vendas, produtos e saldo de estoque.
- **Leitor de Código de Barras Contínuo**: Suporte nativo a leitores USB plug-and-play sem necessidade de clicar no campo de busca.
- **Impressão Térmica de Cupons**: Integração com impressoras de recibo de 58mm e 80mm via spooler do Windows.

---

## 2. Opções de Distribuição Geradas

Os arquivos executáveis são gerados na pasta:
```
dist-electron/
```

### Opção A — Instalador Convencional (`AdegaFlow-Setup.exe`)
Ideal para o computador principal do caixa ou para a máquina de trabalho fixa da loja.

- **Nome do arquivo**: `dist-electron/AdegaFlow-Setup.exe`
- **Funcionalidades**:
  - Assistente de instalação tradicional do Windows (NSIS).
  - Permite escolher o diretório de destino (padrão: `C:\Users\<Usuário>\AppData\Local\Programs\AdegaFlow`).
  - Cria automaticamente o atalho **AdegaFlow** na Área de Trabalho com ícone oficial.
  - Cria entrada no Menu Iniciar do Windows.
  - Registra a entrada no **Painel de Controle / Adicionar ou Remover Programas**, permitindo desinstalação limpa quando desejado.

#### Como Instalar:
1. Copie o arquivo `AdegaFlow-Setup.exe` para o computador desejado.
2. Dê um duplo clique para iniciar o instalador.
3. Siga os passos na tela e conclua.
4. O AdegaFlow será aberto automaticamente e um atalho dourado será adicionado à sua Área de Trabalho.

---

### Opção B — Versão Portátil para Pendrive (`AdegaFlow-Portable.exe`)
Ideal para transporte em pendrives, manutenção ou execução em qualquer computador com Windows sem necessidade de privilégios de administrador ou instalação no sistema operacional.

- **Nome do arquivo**: `dist-electron/AdegaFlow-Portable.exe`
- **Funcionalidades**:
  - Executável único que roda diretamente ao dar duplo clique.
  - Pode ser colocado em qualquer pasta, Área de Trabalho ou diretamente na raiz de um **pendrive USB**.
  - Não faz modificações no Registro do Windows.

#### Como Transportar e Rodar em um Pendrive:
1. Conecte seu pendrive USB no computador.
2. Copie o arquivo `AdegaFlow-Portable.exe` para o pendrive (por exemplo, na letra `E:\` ou `F:\`).
3. *(Opcional para Portabilidade Total de Dados)*: Crie uma pasta chamada `AdegaFlow-Data` na mesma pasta onde está o `AdegaFlow-Portable.exe` no pendrive.
   - Quando essa pasta existir, o aplicativo salvará o banco de dados e as configurações **diretamente no pendrive**. Você poderá desconectar o pendrive, levá-lo para outro computador e abrir exatamente as mesmas vendas e produtos!
   - Se a pasta não for criada, os dados são salvos de forma segura no perfil do Windows da máquina hospedeira (`%APPDATA%\AdegaFlow`).
4. Conecte o pendrive em qualquer computador com Windows 10 ou 11 e dê um duplo clique no `AdegaFlow-Portable.exe`.

---

## 3. Banco de Dados e Segurança da Persistência

O AdegaFlow adota uma arquitetura em camadas para proteger as informações financeiras e de estoque da loja:

1. **MongoDB 7.0 Embutido**:
   - O executável embute o utilitário nativo de alta performance `mongod.exe` (MongoDB Enterprise/Community 7.0).
   - Ao iniciar, o AdegaFlow verifica se já existe uma instância do MongoDB rodando na porta padrão `27017`. Se não existir, ele inicia automaticamente o daemon em segundo plano, sem janelas pretas do CMD visíveis.
2. **Localização Segura dos Dados**:
   - **Instalação Normal**: `%APPDATA%\AdegaFlow\database` (ex: `C:\Users\<SeuUsuario>\AppData\Roaming\AdegaFlow\database`).
   - **Modo Pendrive**: `<Letra-do-Pendrive>\AdegaFlow-Data\database`.
3. **Resistência a Falhas**:
   - O storage engine WiredTiger do MongoDB realiza writes journalizados e checkpoints periódicos a cada 60 segundos.
   - Fechar a janela, desligar o computador ou reiniciar a máquina **não causa corrupção nem perda de lançamentos de estoque**.

---

## 4. Uso em Mais de um Computador na Loja (Rede Local)

Se a adega tiver mais de uma máquina — por exemplo:
- **Computador 1 (Balcão)**: Onde fica o operador com o leitor de código de barras e a gaveta de dinheiro.
- **Computador 2 (Escritório ou 2º Caixa)**: Onde o gerente cadastra mercadorias, confere relatórios ou acompanha as vendas em tempo real.

O AdegaFlow foi desenhado para **eliminar bancos separados que divirjam entre si**. Todas as máquinas operam sobre **o mesmo banco de dados central**.

### Como Configurar a Conexão:

#### Passo 1 — No Computador Principal (Caixa 1):
1. Abra o AdegaFlow Desktop.
2. No menu superior da janela, clique em **Rede & Estações ➔ Ver Dados de Conexão em Rede...** ou clique no botão **"Rede Desktop"** no cabeçalho do sistema.
3. O sistema exibirá o endereço IP local deste computador, por exemplo:
   ```
   http://192.168.0.113:3344
   ```
4. Mantenha o AdegaFlow aberto neste computador principal.

#### Passo 2 — No Segundo Computador (Escritório ou Caixa 2):
Certifique-se de que o segundo computador está conectado à **mesma rede Wi-Fi ou cabo de rede** da adega.

Você tem duas alternativas:
- **Opção Direta pelo Navegador**: Abra o Google Chrome, Microsoft Edge ou Firefox e digite o endereço obtido no Passo 1 (ex: `http://192.168.0.113:3344`). O sistema abrirá com acesso total e em tempo real!
- **Opção pelo Aplicativo Desktop (Modo Terminal)**:
  1. Abra o arquivo de configuração `%APPDATA%\AdegaFlow\config.json` no segundo computador (ou utilize a tela de configurações).
  2. Altere o campo `"mode"` para `"terminal"` e defina `"remoteServerUrl"` para o endereço do Caixa 1:
     ```json
     {
       "mode": "terminal",
       "remoteServerUrl": "http://192.168.0.113:3344"
     }
     ```
  3. Ao abrir o AdegaFlow no segundo computador, ele se conectará diretamente ao Caixa 1, sem inicializar um banco secundário isolado.

> **Benefício**: Quando o Caixa 1 bipar uma cerveja ou vinho, o estoque diminui instantaneamente no computador do escritório. Não há risco de estoques duplicados ou divergentes.

---

## 5. Atalhos Rápidos de Balcão no Windows

O aplicativo oferece teclas de atalho nativas para agilizar o atendimento no balcão:

| Tecla de Atalho | Ação Executada |
| :--- | :--- |
| **`F1`** | Abre imediatamente a tela do **Ponto de Venda / Caixa Rápido** |
| **`F11`** | Alterna entre modo Janela e **Tela Cheia** (ideal para monitores de checkout) |
| **`Ctrl + 1`** | Vai para o **Dashboard Geral** |
| **`Ctrl + 2`** | Abre a tela de **Integração com Caixa Físico e Hardware** |
| **`Ctrl + 3`** | Abre o catálogo de **Produtos** |
| **`Ctrl + 4`** | Abre a tela de **Controle de Estoque** |
| **`Ctrl + 5`** | Abre o **Histórico de Vendas** |
| **`Ctrl + 6`** | Abre o **Fluxo de Caixa / Sessão do Caixa** |
| **`Ctrl + 7`** | Abre o controle de **Despesas Operacionais** |
| **`Ctrl + 8`** | Abre os **Relatórios Gerenciais e DRE** |
| **`Ctrl + +` / `Ctrl + -`** | Aumenta ou diminui o zoom da interface |
| **`Ctrl + 0`** | Restaura o zoom para o tamanho padrão (100%) |

---

## 6. Operação do Leitor de Código de Barras USB

1. Conecte o leitor de código de barras USB em qualquer porta USB do computador. O Windows o reconhece imediatamente como dispositivo HID de teclado.
2. No AdegaFlow, pressione `F1` para abrir o PDV.
3. **Passe os produtos pelo leitor continuamente**:
   - Não é necessário clicar com o mouse no campo de busca a cada leitura.
   - Leituras repetidas incrementam a quantidade automaticamente no carrinho.
   - Se um código bipado não estiver cadastrado no sistema, um alerta sonoro e visual chamativo avisa o operador imediatamente, evitando erros de estoque.
4. Conclua a venda escolhendo a forma de pagamento (Dinheiro, PIX, Cartão Débito, Cartão Crédito ou Dividido). O estoque e o saldo em caixa são atualizados instantaneamente.
