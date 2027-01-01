FROM node:22-bookworm-slim
WORKDIR /opt/bai-writer
COPY server ./server
COPY web ./web
COPY skills ./skills
RUN mkdir -p /var/lib/bai-writer/data && chown node:node /var/lib/bai-writer/data
WORKDIR /var/lib/bai-writer
USER node
CMD ["node","/opt/bai-writer/server/server.js"]
