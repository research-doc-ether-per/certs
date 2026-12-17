#!/usr/bin/env bash
# FIXME: 実行前に検索対象のディレクトリ、旧IP、置換先ホストを確認してください。
ROOT="$HOME/workspace"
OLD_HOST="10.0.2.15"
NEW_HOST=""  # FIXME: 置換先のIPまたはホスト名を指定してください（ポート番号不要）。

# FIXME: find はこの一覧を上書きします。replace の前に対象外の行を削除してください。
FILE_LIST="$ROOT/output/host-files.txt"
list_override=0

# ROOT からの相対パス。* は1階層内、** は0階層以上に一致します。
EXCLUDES=(
  "**/.git"
  "**/docs"
  "**/*.sql"  # 全階層の SQL ファイル
  '*/node_modules'
  '*/README.md'
  '*/scripts/replace_ip.sh'
)

set -euo pipefail
export LC_ALL=C
shopt -s nullglob dotglob

die() { printf 'エラー: %s\n' "$*" >&2; exit 1; }
usage() {
    cat <<'HELP'
使い方:
  replace_host_ip.sh find [旧ホスト] [オプション]
  replace_host_ip.sh replace [旧ホスト [新ホスト]] [オプション]
  --root DIR       検索対象ディレクトリ
  --list FILE      ファイル一覧
  -x, --exclude PATTERN  除外パターンを追加（複数指定可）
  --include-docs   **/docs を検索対象に含める
  --apply          変更を書き込む（既定はプレビュー）
HELP
}
args=()
apply=0
docs=0
while (($#)); do
    case $1 in
        -h|--help) usage; exit 0 ;;
        --apply) apply=1 ;;
        --include-docs) docs=1 ;;
        --root|--list|-x|--exclude|--root=*|--list=*|--exclude=*|-x=*)
            key=${1%%=*}
            if [[ $1 == *=* ]]; then value=${1#*=}
            else
                (($# >= 2)) || die "$key の値が必要です"
                shift
                value=$1
            fi
            case $key in
                --root)
                    ROOT=$value
                    if ((!list_override)); then FILE_LIST="$ROOT/output/host-files.txt"; fi ;;
                --list) FILE_LIST=$value; list_override=1 ;;
                *) EXCLUDES+=("$value") ;;
            esac ;;
        -*) die "不明なオプション: $1" ;;
        *) args+=("$1") ;;
    esac
    shift
done
method=${args[0]-}
case $method in
    find) ((${#args[@]} <= 2 && !apply)) || die 'find の引数が不正です' ;;
    replace)
        ((${#args[@]} <= 3)) || die '引数が多すぎます'
        NEW_HOST=${args[2]:-$NEW_HOST}
        [[ -n $NEW_HOST ]] || die 'NEW_HOST または置換先を指定してください' ;;
    *) usage >&2; exit 2 ;;
esac
OLD_HOST=${args[1]-$OLD_HOST}
valid_host() { [[ $1 =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]]; }
valid_host "$OLD_HOST" || die '旧ホストが不正です'
if [[ $method == replace ]]; then
    valid_host "$NEW_HOST" || die '置換先にはポート番号を含めないでください'
fi
ROOT=${ROOT/#\~\//$HOME/}
FILE_LIST=${FILE_LIST/#\~\//$HOME/}
[[ -d $ROOT ]] || die "ディレクトリがありません: $ROOT"
ROOT=$(realpath -e -- "$ROOT")
script=$(realpath -e -- "$0")
[[ -n $FILE_LIST && ! -L $FILE_LIST && ! -d $FILE_LIST ]] || die '一覧ファイルが不正です'
FILE_LIST=$(realpath -m -- "$FILE_LIST")
[[ $FILE_LIST != "$script" ]] || die '一覧にスクリプト自身は指定できません'
rules=()
for pattern in "${EXCLUDES[@]}"; do
    if ((docs)) && [[ $pattern == "**/docs" || $pattern == docs || $pattern == '*/docs' ]]; then continue; fi
    [[ -n $pattern && $pattern != /* && /$pattern/ != */../* ]] || die "除外指定が不正です: $pattern"
    rules+=("${pattern%/}")
done

# * は1階層内、独立した ** は0階層以上に一致する。
# 親ディレクトリが一致した場合も、その配下をすべて除外する。
excluded() {
    local -a parts rule
    local pattern i j star retry
    [[ $1 == "$script" || $1 == "$FILE_LIST" ]] && return 0
    local rel=${1#"${ROOT%/}/"}
    IFS=/ read -ra parts <<< "$rel"
    for pattern in "${rules[@]}"; do
        IFS=/ read -ra rule <<< "$pattern"
        i=0 j=0 star=-1 retry=0
        while ((j < ${#rule[@]})); do
            if [[ ${rule[j]} == '**' ]]; then
                star=$j retry=$i
                ((++j))
            elif ((i >= ${#parts[@]})); then
                continue 2
            elif [[ ${parts[i]} == ${rule[j]} ]]; then
                ((++i, ++j))
            elif ((star >= 0)); then
                # 直前の ** にもう1階層割り当てて再試行する。
                ((++retry))
                i=$retry j=$((star + 1))
            else
                continue 2
            fi
        done
        return 0
    done
    return 1
}

# ホスト名の一部だけが一致する場合は対象外とする。
token="(?<![a-zA-Z0-9_.-])\Q$OLD_HOST\E(?![a-zA-Z0-9_.-])"
tmp=''
trap 'if [[ -n $tmp ]]; then rm -f -- "$tmp"; fi' EXIT
total=0
search_dir() {
    local path
    [[ -r $1 && -x $1 ]] || die "参照できません: $1"
    for path in "${1%/}"/*; do
        [[ -L $path ]] && continue
        [[ $path != *$'\n'* && $path != *$'\r'* ]] || die 'パスに改行が含まれています'
        excluded "$path" && continue
        if [[ -d $path ]]; then
            search_dir "$path"
        elif [[ -f $path && $path != "$tmp" ]]; then
            if grep -aqP -- "$token" "$path"; then
                printf '%s\n' "$path" >> "$tmp"
                printf '%s\n' "$path"
                ((++total))
            else
                [[ $? == 1 ]] || die "検索に失敗しました: $path"
            fi
        fi
    done
}
if [[ $method == find ]]; then
    mkdir -p -- "$(dirname -- "$FILE_LIST")"
    tmp=$(mktemp -- "$(dirname -- "$FILE_LIST")/.hosts.XXXXXXXX")
    search_dir "$ROOT"
    mv -fT -- "$tmp" "$FILE_LIST"
    tmp=''
    printf '%d 件のファイルを一覧に保存しました: %s\n' "$total" "$FILE_LIST" >&2
    exit 0
fi

# 書き込み前に一覧全体を検証する。
[[ -f $FILE_LIST && -r $FILE_LIST ]] || die "一覧を読み込めません: $FILE_LIST"
declare -A seen=()
targets=()
while IFS= read -r path || [[ -n $path ]]; do
    path=${path#$'\xef\xbb\xbf'}
    path=${path%$'\r'}
    [[ -z $path || $path == '#'* ]] && continue
    [[ $path == "${ROOT%/}/"* && -f $path && $(realpath -e -- "$path") == "$path" ]] ||
        die "対象外のパスまたはシンボリックリンクです: $path"
    excluded "$path" && die "除外対象です: $path"
    [[ -v seen["$path"] ]] && continue
    seen["$path"]=1
    targets+=("$path")
done < "$FILE_LIST"

literal=${OLD_HOST//./[.]}
for path in "${targets[@]}"; do
    if [[ $(stat -c %h -- "$path") != 1 ]] || ! cmp -s -- "$path" <(tr -d '\000' < "$path"); then
        printf 'バイナリまたはハードリンクをスキップします: %s\n' "$path" >&2
        continue
    fi
    count=$(grep -aoP -- "$token" "$path" | wc -l) || {
        [[ $? == 1 ]] && continue
        die "検索に失敗しました: $path"
    }
    if ((apply)) && [[ $OLD_HOST != "$NEW_HOST" ]]; then
        tmp=$(mktemp -- "${path%/*}/.hosts.XXXXXXXX")
        # 区切り文字を共有する連続したホストも置換する。
        sed -E ":next; s/(^|[^a-zA-Z0-9_.-])$literal([^a-zA-Z0-9_.-]|$)/\1$NEW_HOST\2/g; t next" -- "$path" > "$tmp"
        chmod --reference="$path" -- "$tmp"
        mv -fT -- "$tmp" "$path"
        tmp=''
    fi
    printf '%s\t%d 箇所\n' "$path" "$count"
    total=$((total + count))
done
mode='プレビュー（未変更）'
if ((apply)); then mode='置換完了'; fi
printf '%s: %s -> %s（合計 %d 箇所）\n' "$mode" "$OLD_HOST" "$NEW_HOST" "$total" >&2
