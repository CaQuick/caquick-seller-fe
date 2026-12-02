# infra — 맥미니 릴리즈·웹 호스트

판매자 앱에는 서버 코드가 없다. 데이터는 전부 BE API에서 오고, 이 맥미니(셀프호스트 러너 `macmini-seller`)는 두 가지를 맡는다.

- 네이티브 릴리즈: `main` 머지마다 `eas build --local`로 네이티브를 빌드하고, 스토어 계정이 있으면 `eas submit`, 그리고 `eas update`(OTA)를 발행한다.
- 웹 서빙: 같은 코드의 웹 export를 nginx 정적 이미지로 띄워 `seller.caquick.com`에 내보낸다([웹](#웹) 절).

PR 검사(`CI`)와 웹 이미지 빌드는 GitHub 러너에서 돈다.

## 흐름

`main` push → `CI` 성공 → `Release`(`.github/workflows/release.yml`, Environment `production`) 단일 잡:

1. 호스트 락(`scripts/host-lock.mjs`, `127.0.0.1:47391`) — BE jest와 같은 포트라 둘 중 하나만 호스트를 쓴다.
2. `pnpm install` → 도구 점검(`eas whoami`, 플랫폼별 Xcode·pod·fastlane / JDK·sdkmanager).
3. 플랫폼별 `eas fingerprint:generate` → 원장 태그가 있으면 OTA만, 없으면(또는 `force_build`) 빌드.
4. 빌드: iOS는 `production`(ipa, Apple 원격 credentials, `IOS_STORE_READY=true`일 때) 또는 `production-simulator`(tar.gz). Android는 `production`(AAB, 자체 keystore) + 제출 전엔 `production-apk`.
5. 시크릿이 있으면 `eas submit --path`(TestFlight · Play 내부 테스트).
6. 원장 태그 push → `eas update --channel production --platform <p>` + `runtimeVersion == fingerprint` 검증 → 아티팩트 업로드(14일) → 시크릿 삭제 → 락 해제 → Discord.

**원장 태그**(`shipped/<platform>/<hash>` 제출까지 성공, `built/<platform>/<hash>` 아티팩트만)는 로컬 빌드의 유일한 기록이다 — EAS 대시보드에 남지 않는다. **태그를 지우지 않는다.** 지우면 다음 머지에서 같은 fingerprint를 다시 빌드한다(무해하지만 시간 낭비).

fingerprint 계산과 `eas update --channel production`은 **이 호스트에서만** 한다. 개발 머신·ubuntu에서 발행하면 해시가 달라 기존 바이너리가 업데이트를 영영 못 받을 수 있다. `preview` 채널은 자유.

## 새 호스트 준비(1회)

디스크 약 35~40 GB(Xcode·시뮬레이터 런타임·Android SDK/NDK·캐시).

### 1. Xcode(사용자, Apple ID 필요)

SDK 57은 Xcode 26.4 이상. App Store 또는 developer.apple.com에서 설치한 뒤:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -runFirstLaunch
xcodebuild -downloadPlatform iOS      # 시뮬레이터 런타임 약 8.5 GB
xcodebuild -version
```

Xcode 전에는 `workflow_dispatch(platform=android)`만 돈다 — 도구 점검이 플랫폼별이라 iOS 도구가 없어도 Android 빌드는 막히지 않는다.

### 2. brew 도구

```bash
brew install openjdk@17                     # zulu@17 cask는 pkg 설치에 sudo 비밀번호가 필요해 무인 설치가 안 된다
brew install --cask android-commandlinetools
brew install cocoapods fastlane watchman    # iOS 로컬 빌드는 시뮬레이터 프로필도 fastlane(gym)·CocoaPods가 필요하다
npm install -g eas-cli                      # expo-doctor가 레포 devDependency를 막아 전역으로 둔다(npm 전역 prefix가 /opt/homebrew라 /opt/homebrew/bin/eas)
```

### 3. Android SDK

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
sdkmanager --sdk_root="$ANDROID_HOME" --licenses
sdkmanager --sdk_root="$ANDROID_HOME" "platform-tools" "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006" "cmake;3.22.1" "cmdline-tools;latest"
```

RN 0.86 템플릿 기준(compileSdk 36, NDK 27.1). New Architecture의 `libappmodules.so` 컴파일에 NDK·CMake가 필요하다.

### 4. 러너 등록(`macmini-seller`)

BE 러너 tarball을 재사용한다(`~/actions-runner/actions-runner-osx-arm64-2.337.0.tar.gz`). 디렉터리는 다른 러너와 분리한다.

```bash
mkdir -p ~/actions-runner-seller && cd ~/actions-runner-seller
tar xzf ~/actions-runner/actions-runner-osx-arm64-2.337.0.tar.gz
token=$(gh api -X POST repos/CaQuick/caquick-seller-fe/actions/runners/registration-token --jq .token)
./config.sh --url https://github.com/CaQuick/caquick-seller-fe --token "$token" \
  --name macmini-seller --labels macmini-seller --work _work --unattended --replace
```

러너가 시작 시 읽는 환경(`.env`·`.path`) — 잡은 로그인 셸을 거치지 않으므로 여기 없으면 `java`·`sdkmanager`·`pod`를 못 찾는다:

```bash
cat > .env <<'EOF'
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
ANDROID_HOME=/Users/cha/Library/Android/sdk
ANDROID_SDK_ROOT=/Users/cha/Library/Android/sdk
LANG=en_US.UTF-8
EOF
echo "/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/Users/cha/Library/Android/sdk/platform-tools:/Users/cha/Library/Android/sdk/cmdline-tools/latest/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" > .path
./svc.sh install && ./svc.sh start      # LaunchAgent(SessionCreate) — 기존 두 러너와 같은 방식
```

`config.sh`가 만드는 `.path`에는 실행한 셸의 임시 경로가 섞이므로 위 `echo`로 반드시 덮어쓴다. brew cask가 `sdkmanager`를 `/opt/homebrew/bin`에도 링크해 맨 이름은 cask 쪽 버전으로 잡히지만, 워크플로는 `$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager` 절대경로를 쓰고 Gradle은 `ANDROID_HOME`을 보므로 영향이 없다.

`svc.sh install`이 자동 모드에서 막히면 사용자가 직접 한 번 실행한다. 등록 확인: `gh api repos/CaQuick/caquick-seller-fe/actions/runners --jq '.runners[] | {name, status, labels: [.labels[].name]}'`.

### 5. Android 업로드 keystore

스토어 계정 전에도 Android는 자체 keystore로 서명한다. 이 키가 나중에 **Play 업로드 키**가 되므로 분실하면 안 된다.

```bash
mkdir -p ~/caquick-secrets/seller && chmod 700 ~/caquick-secrets/seller && cd ~/caquick-secrets/seller
export ANDROID_KEYSTORE_PASSWORD=$(openssl rand -base64 24) ANDROID_KEY_PASSWORD=$(openssl rand -base64 24)
keytool -genkey -v -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass:env ANDROID_KEYSTORE_PASSWORD -keypass:env ANDROID_KEY_PASSWORD -alias caquick-seller -keystore release.keystore \
  -dname "CN=com.caquick.seller,O=CaQuick,C=KR"
printf 'ANDROID_KEYSTORE_PASSWORD=%s\nANDROID_KEY_ALIAS=caquick-seller\nANDROID_KEY_PASSWORD=%s\n' \
  "$ANDROID_KEYSTORE_PASSWORD" "$ANDROID_KEY_PASSWORD" > android-keystore.env
chmod 600 android-keystore.env release.keystore
# 비밀값은 명령줄 인자 대신 stdin으로 넘긴다(프로세스 목록·셸 기록에 남지 않게)
gh api -X PUT repos/CaQuick/caquick-seller-fe/environments/production >/dev/null   # 없으면 secret set -e가 404
base64 < release.keystore | gh secret set ANDROID_KEYSTORE_BASE64 -R CaQuick/caquick-seller-fe -e production
printf %s "$ANDROID_KEYSTORE_PASSWORD" | gh secret set ANDROID_KEYSTORE_PASSWORD -R CaQuick/caquick-seller-fe -e production
printf %s caquick-seller | gh secret set ANDROID_KEY_ALIAS -R CaQuick/caquick-seller-fe -e production
printf %s "$ANDROID_KEY_PASSWORD" | gh secret set ANDROID_KEY_PASSWORD -R CaQuick/caquick-seller-fe -e production
unset ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD
```

잡은 시크릿을 `.secrets/release.keystore` + `credentials.json`으로 복원하고(`credentialsSource: local`) 끝나면 지운다. 레포의 `.gitignore`가 `*.keystore`·`credentials.json`·`.secrets/`를 막는다.

### 6. Expo

조직 `caquick`, 프로젝트 `@caquick/caquick-seller`(ID `491006a8-4cc4-40df-bdd6-bde68ddb5195`). robot user `caquick-seller-ci`(Developer)의 토큰을 `EXPO_TOKEN`으로 등록한다.

```bash
tr -d ' \r\n' < ~/caquick-secrets/seller-expo-token.txt | gh secret set EXPO_TOKEN -R CaQuick/caquick-seller-fe -e production
```

- `app.config.ts`가 동적 설정이라 `eas init`이 projectId를 쓰지 못한다 — `EAS_PROJECT_ID` 상수로 `extra.eas.projectId`·`updates.url`을 둔다(`owner: 'caquick'`).
- 업데이트 채널 `production`·`preview`·`development`(같은 이름 브랜치)는 `eas channel:create <이름>`으로 만들었다.
- FCM V1 서비스 계정 키는 `eas credentials -p android` → Google Service Account → FCM V1에서 올린다(대화형 전용).
- 로컬 빌드는 EAS Secret 가시성 환경변수를 못 읽으므로 비밀값은 전부 GitHub Environment에 둔다. EAS 환경변수가 하나도 없으면 `--environment`를 준 명령이 JSON 앞 stdout에 안내 줄을 붙이므로, 워크플로는 JSON 시작 줄부터 읽는다.

### 7. Firebase(Android 푸시)

Firebase 프로젝트에 Android 앱 `com.caquick.seller`를 등록하고 두 파일을 `~/caquick-secrets/seller/`(600)에 둔다. SHA 인증서 지문은 FCM에 필요 없다(Google 로그인·App Check용).

- `google-services.json` → Environment 시크릿 `GOOGLE_SERVICES_JSON_BASE64`. 잡이 `$RUNNER_TEMP`에 복원해 `GOOGLE_SERVICES_JSON` 경로로 app.config에 넘긴다. 레포 밖에 두는 건 `--local` 빌드가 git 기준으로 프로젝트를 복사해 무시된 `.secrets/`를 빠뜨리기 때문이다. fingerprint가 파일 내용을 해시하므로 파일을 바꾸면 Android 새 빌드가 돈다.
- FCM V1 서비스 계정 키(JSON) → EAS credentials(Android → FCM V1). Expo Push Service가 이 키로 FCM에 보낸다.

```bash
base64 < ~/caquick-secrets/seller/google-services.json | tr -d '\n' \
  | gh secret set GOOGLE_SERVICES_JSON_BASE64 -R CaQuick/caquick-seller-fe -e production
```

## 시크릿·변수(Environment `production`)

| 이름                                                             | 종류        | 필수         | 없을 때                                        |
| ---------------------------------------------------------------- | ----------- | ------------ | ---------------------------------------------- |
| `EXPO_TOKEN`                                                     | secret      | 필수         | 잡 실패(도구 점검의 `eas whoami`)              |
| `ANDROID_KEYSTORE_BASE64` · `ANDROID_KEYSTORE_PASSWORD`          | secret      | Android 빌드 | Android 빌드 단계 실패                         |
| `ANDROID_KEY_ALIAS` · `ANDROID_KEY_PASSWORD`                     | secret      | Android 빌드 | 동일                                           |
| `ASC_API_KEY_P8_BASE64` · `ASC_API_KEY_ID` · `ASC_API_ISSUER_ID` | secret      | 선택         | iOS submit 건너뜀, 원장은 `built/`             |
| `ASC_APP_ID`                                                     | variable    | 선택         | iOS submit 건너뜀                              |
| `IOS_STORE_READY`                                                | variable    | 선택         | `true`가 아니면 `production-simulator`(tar.gz) |
| `GOOGLE_SERVICES_JSON_BASE64`                                    | secret      | Android 푸시 | 경고 후 진행, Android 푸시 토큰 등록 실패      |
| `PLAY_SERVICE_ACCOUNT_JSON_BASE64`                               | secret      | 선택         | Android submit 건너뜀, 원장은 `built/`         |
| `DISCORD_WEBHOOK_URL`                                            | secret      | 선택         | 알림 생략                                      |
| `SELLER_WEB_DEPLOY_DIR`                                          | variable    | 선택         | `/Users/cha/caquick-seller-web-deploy`         |
| `SELLER_WEB_HOST_PORT`                                           | variable    | 선택         | `8091`(웹 진단 포트)                           |
| `CODECOV_TOKEN`                                                  | repo secret | 선택         | CI 업로드 생략                                 |

`ASC_API_KEY_ID`·`ASC_API_ISSUER_ID`·`ASC_APP_ID`는 `eas.json`의 `submit.production.ios`에도 적어야 한다(지금은 `TODO_*`). 시크릿이 생기면 다음 main 머지(또는 `force_build`)에서 `shipped/` 원장이 비어 있어 스토어 빌드+제출이 한 번 자동으로 돈다.

## 첫 빌드

Actions → `Release` → Run workflow: `platform=android`, `force_build=true`, `submit=auto`. 콜드 빌드는 Gradle·NDK 다운로드 포함 15~25분으로 추정한다(M1 16 GB) — 실측 시간을 여기 적는다. iOS는 Xcode 설치 뒤 `platform=ios`로 같은 절차. 아티팩트(`seller-<sha>`)의 APK는 실기기에 `adb install`, 시뮬레이터 tar.gz는 풀어서 `xcrun simctl install booted <.app>`.

| 플랫폼  | 콜드 | 웜  |
| ------- | ---- | --- |
| Android | —    | —   |
| iOS     | —    | —   |

## 롤백

- OTA 되돌리기: Release를 `republish_group=<update group ID>`로 실행하면 그 그룹을 재발행하고 종료한다(빌드·OTA 없음). 그룹 ID는 `eas update:list --branch production`.
- 네이티브 내장 번들로: 호스트에서 `eas update:roll-back-to-embedded --channel production --runtime-version <fingerprint> --environment production`.
- 네이티브 자체를 되돌리는 건 스토어 재제출뿐이다 — 이전 커밋으로 `revert` PR → main.

## 운영 호스트 보호

- `concurrency: seller-release`(빌드 잡끼리 직렬) + 호스트 락(BE jest와 직렬) + `nice -n 15` + `GRADLE_OPTS -Dorg.gradle.daemon=false -Dorg.gradle.workers.max=4 -Dorg.gradle.jvmargs=-Xmx3g` + `timeout-minutes: 120`.
- 캐시는 호스트에 남는다(`~/.gradle`, `~/.cocoapods`, `~/Library/Caches/CocoaPods`, `~/Library/Developer/Xcode/DerivedData`, `~/.cache/eas-cli`). 디스크가 차면 DerivedData부터 지운다.
- `eas build --local`은 레포를 임시 디렉터리에 복제해 prebuild한다 — 작업 트리에 `ios/`·`android/`가 남지 않는다.
- 스토어 서명(iOS `production`)으로 전환할 때 launchd 세션의 키체인 접근을 실측한다. 실패하면 잡 안에 전용 키체인 생성 단계를 추가한다(BE GHCR `-25308`과 같은 계열).

## 점검

```bash
gh run list -R CaQuick/caquick-seller-fe -w Release -L 5
git ls-remote --tags https://github.com/CaQuick/caquick-seller-fe 'built/*' 'shipped/*'
lsof -nP -iTCP:47391 -sTCP:LISTEN          # 호스트 락 보유자(없으면 비어 있음)
launchctl list | grep actions.runner        # 러너 3개(be·admin·seller)
```

## 웹

판매자 웹(`https://seller.caquick.com`)은 nginx 정적 이미지 1개다. BE compose(프로젝트 `caquick`)의 네트워크 `caquick_default`에 external로 참여하고, BE 쪽 cloudflared가 `seller.caquick.com → http://caquick-seller-web:80`으로 라우팅한다. 인바운드 포트는 열지 않는다. 관리자 FE(`caquick-admin`, 8090)와 같은 구조다.

| 파일                         | 역할                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile`·`.dockerignore` | `pnpm install` → `expo export --platform web`(`.env.production`의 `EXPO_PUBLIC_*`) → `nginx:1.27-alpine`                      |
| `infra/nginx.conf`           | SPA 폴백, `/healthz`, gzip(js·css·json·svg·otf, woff2 제외), `/_expo/static/`·`/assets/` 1년 immutable, `index.html` no-cache |
| `infra/security-headers.inc` | CSP·X-Frame-Options·Permissions-Policy·X-Robots-Tag 등. 지시어 1개 = 1줄(따옴표 안 줄바꿈은 cloudflared 502)                  |
| `infra/web-compose.yml`      | 서비스 `web`(컨테이너 `caquick-seller-web`), 진단용 `127.0.0.1:8091`, 메모리 64m                                              |
| `infra/web-deploy.sh`        | pull → up → healthy 대기(90초) → 이미지 정리. healthy가 안 되면 비영 종료로 잡을 실패시킨다                                   |

### 흐름

`main` push → `CI` 성공 → `Web Image`(`.github/workflows/web-image.yml`) → `Web Deploy`(`web-deploy.yml`) → Discord.

- `Web Image`: ubuntu-24.04-arm에서 linux/arm64로 빌드해 `ghcr.io/caquick/caquick-seller-web:<커밋 sha 40자>`로 push한다. PR에서는 빌드만 한다(Dockerfile 게이트).
- `Web Deploy`: 러너 `macmini-seller`, Environment `production`. 배포 디렉터리(`SELLER_WEB_DEPLOY_DIR`)에 `web-compose.yml`·`web-deploy.sh`를 복사하고 `.env`(`IMAGE`·`IMAGE_TAG`·`SELLER_WEB_HOST_PORT`, 600)를 쓴 뒤 `web-deploy.sh`를 돌린다.
  - main 끝이 아닌 커밋의 이미지는 자동 배포하지 않는다. main 끝은 실행할 때 API로 읽어, 옛 실행을 Re-run해도 옛 이미지가 다시 나가지 않는다.
  - 맥 docker CLI의 키체인 helper를 피하려고 잡 전용 `DOCKER_CONFIG`로 GHCR에 로그인한다(BE·관리자와 같은 방식).
  - pull·up뿐이라 호스트 락은 잡지 않는다.
- **러너 공유**: `Release`와 같은 러너다. 러너는 잡을 하나씩 돌리므로 네이티브 빌드가 도는 릴리즈에서는 웹 배포가 그 뒤로 줄을 선다(네이티브 빌드 약 20분). OTA만 나가는 릴리즈는 몇 분이면 끝난다.

### 처음 한 번

1. BE compose가 떠 있어야 한다(네트워크 `caquick_default`).
2. 첫 `Web Image` push가 GHCR 패키지 `caquick-seller-web`을 만든다. 패키지 설정에서 이 레포와 연결돼 있는지(이미지 라벨 `org.opencontainers.image.source`)와 Actions 접근에 `caquick-seller-fe`가 있는지 본다. 없으면 `Web Deploy`의 pull이 거부된다.
3. Cloudflare 터널 ingress에 `seller.caquick.com` → `http://caquick-seller-web:80`을 넣고, DNS에 CNAME(프록시)을 추가한다.

### 롤백

Actions → `Web Deploy` → Run workflow(main)에 `image_tag` = 되돌릴 커밋의 전체 sha. 그 sha의 main push `CI`가 성공한 기록이 없으면 잡이 실패하고, 이미지가 GHCR에 없으면 pull에서 실패한다. 웹은 OTA·스토어와 따로 되돌아간다.

### 점검

```bash
curl -s http://127.0.0.1:8091/healthz                     # ok
curl -sI http://127.0.0.1:8091/orders/1 | grep -i -E 'content-security-policy|x-robots-tag|cache-control'
docker compose -f /Users/cha/caquick-seller-web-deploy/web-compose.yml ps
gh run list -R CaQuick/caquick-seller-fe -w 'Web Deploy' -L 5
```

로컬에서 이미지를 확인할 때는 다른 이름·포트를 쓰고 끝나면 지운다. 로컬 BE에 붙이려면 빌드 인자로 주소를 넣고(비우면 `.env.production`), CSP `connect-src`에 같은 주소를 더한 헤더 파일을 `-v`로 덮어쓴다. 로컬 BE는 `FRONTEND_BASE_URL`에 `http://localhost:18091`을 넣어 띄운다.

```bash
~/caquick-wt/run-locked.sh docker build -t caquick-seller-web:local-test \
  --build-arg API_BASE_URL=http://localhost:4100 --build-arg WS_URL=ws://localhost:4100/graphql .
sed 's#connect-src #connect-src http://localhost:4100 ws://localhost:4100 #' infra/security-headers.inc > /tmp/seller-web-local.inc
docker run -d --name seller-web-test -p 127.0.0.1:18091:80 \
  -v /tmp/seller-web-local.inc:/etc/nginx/conf.d/security-headers.inc:ro caquick-seller-web:local-test
docker rm -f seller-web-test && docker rmi caquick-seller-web:local-test
```
