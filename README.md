# A Criatura Simpática

Oficina colaborativa de escrita criativa e gestão de tarefas em equipa, com livro da turma e painel do professor.

## Publicar o site público no GitHub Pages

Este repositório já inclui o workflow automático em `.github/workflows/deploy.yml`.

1. Crie um repositório público no GitHub (por exemplo, `a-criatura-simpatica`).
2. Envie o código para a branch `main`:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Publicar A Criatura Simpática"
   git remote add origin https://github.com/SEU_UTILIZADOR/a-criatura-simpatica.git
   git push -u origin main
   ```
3. No GitHub, abra **Settings → Pages** e, em **Build and deployment → Source**, selecione **GitHub Actions**.
4. O workflow **Publicar site no GitHub Pages** compila automaticamente a pasta `dist/` e publica o site em:
   `https://SEU_UTILIZADOR.github.io/a-criatura-simpatica/`

> **Nota sobre a versão pública estática vs. servidor com IA:**  
> No GitHub Pages (alojamento estático), toda a oficina, gestão de tarefas, livro da turma e orientações manuais do professor funcionam e ficam guardados no navegador (`localStorage`). As funcionalidades de IA com Gemini e sincronização em tempo real por WebSocket requerem a execução do servidor Node (`npm run dev` ou `npm start`) com a variável `GEMINI_API_KEY` configurada.
