# Estoque-App (Almoxarifado)

Aplicativo web para controle de **Entradas e Saídas de materiais no Almoxarifado**, preparado para rodar com **Supabase** (Auth + PostgreSQL + RLS) e hospedagem estática no **GitHub Pages**.

## Funcionalidades Iniciais

- **Side Nav expansível** (botão de 3 traços horizontais) com:
  - **Saídas** (registro de retiradas vinculadas ao funcionário)
  - **Estoque** (saldo atual, cadastro de materiais e histórico/lançamento de **Entradas**)
  - **Funcionários** (cadastro de colaboradores da empresa para vincular nas saídas)
  - **Configurações** (ícone de engrenagem no final da Side Nav)
- **Autenticação & Cargos**:
  - Cadastro de conta com **Nome**, **Gmail** e **Senha**
  - Cargos configurados: `Admin` (ADM do app), `Técnico de Segurança`, `Almoxarife`, `Engenheiro`, `Supervisor`, `Encarregado` e `Administrativo` (cargo da empresa, sem privilégio ADM do app)
  - O **primeiro usuário** cadastrado no banco recebe automaticamente o cargo `Admin`
- **Tema automático do dispositivo** (claro ou escuro), com opção manual em **Configurações**.

## Como Configurar o Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No painel do Supabase, acesse **SQL Editor → New query**, cole todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) e clique em **Run**.
3. Acesse **Project Settings → API** (ou **API Keys**) e copie:
   - **Project URL** (`https://seu-projeto.supabase.co`)
   - **Chave pública** (`anon` / `publishable` key — **nunca** use `service_role` / `secret`).
4. Cole esses dois valores em [`js/config.js`](./js/config.js) (ou informe direto pela interface do app em **Conectar Supabase**).
5. Em **Authentication → URL Configuration** no Supabase, adicione a URL do seu GitHub Pages em **Site URL** e **Redirect URLs**:
   - `https://anthony172129.github.io/Estoque-App/`

## Como Hospedar no GitHub Pages

1. Faça push da branch `main` para o GitHub.
2. No repositório no GitHub, vá em **Settings → Pages**.
3. Em **Build and deployment → Source**, selecione **Deploy from a branch**.
4. Escolha a branch **`main`** e a pasta **`/ (root)`**, depois clique em **Save**.
5. Em ~1 minuto o app estará no ar em `https://anthony172129.github.io/Estoque-App/`.