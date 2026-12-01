# Rei da Tilápia na nuvem: servidor Python puro (sem bibliotecas extras).
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 REI_NUVEM=1 REI_DADOS=/dados REI_PORTA=8080
WORKDIR /sistema/app
COPY app/*.py ./
COPY app/static ./static
RUN mkdir -p /dados /componentes
VOLUME /dados
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if b'versao' in urllib.request.urlopen('http://127.0.0.1:8080/api/config', timeout=4).read() else 1)"
CMD ["python", "servidor.py", "--sem-navegador"]
