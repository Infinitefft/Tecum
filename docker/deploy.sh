#!/usr/bin/env bash
set -euo pipefail

revision="${1:?请提供需要部署的 Git 提交号}"
shift
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid commit SHA' >&2; exit 1; }
prompt_file=''
config_only=false
while [[ "${1:-}" == --* ]]; do
    case "$1" in
        --prompt-file)
            prompt_file="${2:?请提供提示词暂存文件名}"
            [[ "$prompt_file" =~ ^\.env\.prompt-[0-9]+-[0-9]+$ ]] || { echo 'Invalid prompt file' >&2; exit 1; }
            shift 2 ;;
        --config-only) config_only=true; shift ;;
        *) printf 'Unknown option: %s\n' "$1" >&2; exit 1 ;;
    esac
done
services=("$@")
if ((${#services[@]} == 0)) && [[ "$config_only" == false ]]; then
    services=(web api agent)
fi

declare -A changed=()
for service in "${services[@]}"; do
    case "$service" in
        web|api|agent) changed[$service]=1 ;;
        *) printf 'Unsupported deployment service: %s\n' "$service" >&2; exit 1 ;;
    esac
done

cd /home/ubuntu/tecum
env_tmp=''
trap 'rm -f -- ${env_tmp:+"$env_tmp"} ${prompt_file:+"$prompt_file"}' EXIT

if [[ -n "$prompt_file" ]] && ! grep -q '[^[:space:]]' "$prompt_file"; then
    echo 'System prompt must not be empty' >&2
    exit 1
fi

# 获取代码，并切换到本次流水线对应的提交。
git fetch origin main
if [[ "$(git rev-parse origin/main)" != "$revision" ]]; then
    printf 'Refusing to deploy an outdated commit: %s\n' "$revision" >&2
    exit 1
fi
git checkout --detach "$revision"

# 从实际运行的容器接续版本，首次使用无需手动修改服务器环境文件。
declare -A tags=()
for service in postgres agent api web; do
    image="$(sudo -n /usr/bin/docker inspect "tecum-$service-1" --format '{{.Config.Image}}')"
    prefix="ghcr.io/infinitefft/tecum-$service:"
    if [[ "$image" != "$prefix"* ]]; then
        printf 'Unexpected image for %s: %s\n' "$service" "$image" >&2
        exit 1
    fi
    tags[$service]="${image#"$prefix"}"
done
for service in "${!changed[@]}"; do
    tags[$service]="$revision"
done

compose() {
    # 脚本通过 SSH 标准输入传入，容器命令不能抢读后续发布命令。
    sudo -n env \
        POSTGRES_IMAGE_TAG="${tags[postgres]}" \
        AGENT_IMAGE_TAG="${tags[agent]}" \
        API_IMAGE_TAG="${tags[api]}" \
        WEB_IMAGE_TAG="${tags[web]}" \
        /usr/bin/docker compose \
        --env-file .env.deploy \
        -f compose.deploy.yaml \
        "$@" < /dev/null
}

if ((${#services[@]} > 0)); then
    compose pull "${services[@]}"
fi
if [[ -n "${changed[web]:-}" ]]; then
    compose run --rm --no-deps web nginx -t
else
    compose exec -T web nginx -t
fi

if [[ -n "${changed[api]:-}" ]]; then
    compose run --rm --no-deps api sh -c \
        'GOOSE_DRIVER=postgres GOOSE_DBSTRING="$DATABASE_URL" goose -dir /app/migrations up'
fi

prompt_changed=false
if [[ -n "$prompt_file" ]] && ! cmp -s "$prompt_file" agent/prompts/system.local.md; then
    # 原子替换文件后需重建容器，重新挂载并在启动时读取提示词。
    mkdir -p agent/prompts
    chmod 644 "$prompt_file"
    mv -- "$prompt_file" agent/prompts/system.local.md
    prompt_changed=true
fi

if [[ -n "${changed[agent]:-}" ]] || [[ "$prompt_changed" == true ]]; then
    compose up -d --no-build --no-deps --force-recreate --wait --wait-timeout 90 agent
fi
# API 启动时读取 Agent 模型目录；仅更新 Agent 时也需重建 API，但沿用旧镜像。
if [[ -n "${changed[api]:-}${changed[agent]:-}" ]]; then
    compose up -d --no-build --no-deps --force-recreate --wait --wait-timeout 90 api
fi

if [[ -n "${changed[web]:-}" ]]; then
    compose up -d --no-build --no-deps --force-recreate web
elif [[ -n "${changed[api]:-}${changed[agent]:-}" ]]; then
    # API 重建后地址可能变化，reload 让 Nginx 重新解析上游地址。
    compose exec -T web nginx -s reload
fi

# 检查新旧服务的实际版本，防止健康接口由旧容器返回而误报发布成功。
for service in postgres agent api web; do
    running_image="$(sudo -n /usr/bin/docker inspect "tecum-$service-1" --format '{{.Config.Image}}')"
    if [[ "$running_image" != "ghcr.io/infinitefft/tecum-$service:${tags[$service]}" ]]; then
        printf 'Unexpected image for %s: %s\n' "$service" "$running_image" >&2
        exit 1
    fi
done

# 验证公开 HTTPS 入口到 API、数据库的链路。
curl --fail --silent --show-error \
    --retry 5 \
    --retry-connrefused \
    --retry-delay 2 \
    --max-time 10 \
    https://tecum.bytesync.cn/healthz

# 保存独立版本，后续手动 compose 操作也使用同一组镜像；保留其他环境配置。
umask 077
env_tmp="$(mktemp .env.deploy.XXXXXX)"
awk '!/^(POSTGRES|AGENT|API|WEB)_IMAGE_TAG=/' .env.deploy > "$env_tmp"
for service in postgres agent api web; do
    printf '%s_IMAGE_TAG=%s\n' "${service^^}" "${tags[$service]}" >> "$env_tmp"
done
mv "$env_tmp" .env.deploy

# 一次性回填历史作品尺寸。先恢复 Web 访问，避免 OSS 读取阻塞 Nginx 切换。
if [[ -n "${changed[api]:-}" ]]; then
    printf '\nRunning creation image size backfill\n'
    compose run --rm --no-deps api /app/backfill-image-sizes -env production
fi

printf '\nDeployed commit: %s\n' "$revision"
