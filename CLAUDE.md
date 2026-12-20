# Instruções do repositório

- A compilação do APK deve ser sempre feita pelo workflow "APK Android" (`.github/workflows/android.yml`). Não compile o APK localmente nem por outro workflow.
- O APK Oficial (`android.yml`) e o APK TESTE (`gluxo-apk-debug.yml`) partem do MESMO commit da apk-oficial e usam o MESMO bundle web em modo PÚBLICO, ativado de forma explícita (`GLUXO_PUBLICO=1`) em `android:prepare` e na PWA. Só diferem em identificador, nome, assinatura e versionName/versionCode. Não crie outro workflow nem outra branch com código funcional divergente; `scripts/gluxo-build-publico.js` faz as verificações compartilhadas.
