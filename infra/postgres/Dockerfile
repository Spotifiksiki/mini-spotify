FROM golang:1.27.5-bookworm@sha256:d545147393d9f53226bb60624f0f53a6173493c9d3eb456ec800e15b9152036e AS gosu
ADD --checksum=sha256:d296a638f91b49c75344b212f1a24bed4a5b44acf3da9a7f2a41abfea851d4ee https://api.github.com/repos/tianon/gosu/tarball/1.20 /src.tar.gz
WORKDIR /src
RUN tar -xzf /src.tar.gz --strip-components=1 -C /src \
    && go mod edit -require=golang.org/x/sys@v0.44.0 \
    && go mod tidy \
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /gosu .

FROM pgvector/pgvector:0.8.7-pg17-bookworm@sha256:b513c48566e4777cd3370451400000c78eda6a08131d68f4c31d4a76f27bd8fd AS vector
FROM postgres:17.12-trixie@sha256:1b1eb5b6a5814539681da4115da7c68dba070af277f94e0a771b05d3b2ff4b3a AS runtime
COPY --from=vector /usr/lib/postgresql/17/lib/vector.so /usr/lib/postgresql/17/lib/vector.so
COPY --from=vector /usr/share/postgresql/17/extension/vector* /usr/share/postgresql/17/extension/
COPY --from=gosu /gosu /usr/local/bin/gosu
COPY --from=gosu /src/LICENSE /usr/local/share/licenses/gosu/LICENSE
