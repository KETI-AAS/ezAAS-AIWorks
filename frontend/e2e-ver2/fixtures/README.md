# 화면 시험 견본

모두 합성이거나 공개 데이터다. 회사 데이터는 없다. 바이트가 정본이라 `.gitattributes` 로 줄바꿈 변환을 끈다.

## 자리

맨 위의 `<키>.aasx` 와 `ai4i2020-train-contract55.csv` 는 `stack/seed.py` 가 이 자리에서 읽는다. 옮기지 않는다.

## 다시 만들기

- `python -I make_crash_bundle.py` — 「실행하면 멈춤」 묶음(`bundles/910013-crash-bundle.zip`). `910012-bundle.zip` 의 `entry.py` 맨 위에 예외 한 줄을 더한다.
- `python -I make_expected.py` — `expected/` 셋. catboost 가 없으면 `--docker "<docker 명령>" --mount <docker 가 보는 이 폴더>` 로 `aas/bento-catboost:py3.12` 안에서 돌린다. in-ref 결과가 묶음의 `reference/output.json` 과 다르면 멈춘다. 확률 모델 묶음(`910009-bundle.zip`)을 쓴다.

## 쓰는 Instance

910001 · 910004 · 910009 · 910012 · 910013 · 910014 (`<키>.aasx`). 여섯의 데이터셋 주소가 같아, 하나를 등록하면 나머지의 데이터셋 제목이 잠긴다.

## 해시

AI4I 2020 은 UCI 공개 데이터(https://doi.org/10.24432/C5HS5C, CC BY 4.0, 출처 표기 의무)다.

| 파일 | 출처 | 바이트 | sha256 |
|---|---|---|---|
| 910001.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3674 | 299b30bb9ba0ea00ed155dbe255e6bf8ff2a14bdae70b4058ff20e9ad67eb534 |
| 910004.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3672 | 3b9b23647e1497cbe82d9d4ac07925272b28cce83a99b74d3669f88959098732 |
| 910009.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3673 | 93c23e57c2d54f8326730c7c1a01493fbc616a2d5baf91224dab92b925c5e419 |
| 910012.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3743 | 4543f86d56a4c8024e1446ba3dc8773c10f271472454faa2c8560a6159843332 |
| 910013.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3746 | 1843b1f52ca7d75a5112434a8eca6fda5517e069f9b0aac81e661f39eee169a4 |
| 910014.aasx | 합성(지어낸 식별자 urn:poc-seed) | 3746 | 3485a70e7e8ec9068f965dd3082943b608a9ba6ae6b920ff98452a3d063a001b |
| bundles/910001-bundle.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 98575 | a958baf76581dc9593d1efc58ce68682c90fce36e97d759d40907527bc491bde |
| bundles/910004-bundle.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 98715 | 800bc70b6896b8a523b1aaf2cced33a5517efe8ce81b88ecf0b035eab4f65ae0 |
| bundles/910009-bundle.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 98575 | a95278182bb79455de2202fceb0b105bbe014d68d96a47a5a4446191fb3254b8 |
| bundles/910012-bundle.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 98468 | 8ecaca82c27e821cdeb0de84a62060dd2aaacdb8a54ba3e7248ef7e19e61b307 |
| bundles/910013-crash-bundle.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 98508 | c60611d5d4f74a8b14843fd693f2dcc2b8cf9628084f9493db4827100fae3b81 |
| bundles/bundle-no-entry.zip | 공개 데이터(AI4I 2020)로 학습한 시험 모델과 합성 실행 코드 | 342491 | 99f4ad9799bb54bab0d19fdad53e181af4c760baa3716dcb934a99749760ea7d |
| bundles/not-a-bundle.zip | 합성(글 한 개) | 136 | cfd45f00635097506adee34b5e2fe72f3896990bf802ba0b611d96a22052ef69 |
| ai4i2020-train-contract55.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 293115 | 1c73c2fed1a1b7f2a428a22cb26a4b32e78d5195182c6555817402abdc586ef0 |
| tables/column-notes.csv | 합성(열 설명표) | 273 | 69760324f4a1feb3704e0386e58676da3db24517c7e59dbc45bfc0a3566c94cf |
| tables/in-big10000.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 283100 | dbe0922ad8f6bb02ed74346f8177dfe2357ed744c217c5c983b74e8a9bb5457c |
| tables/in-changed.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 243 | 4abf75a2c5d817e8b52b59ef21c13bb7688720e473086a895ea5f3ecb23e7626 |
| tables/in-ref-title-rows-date.xlsx | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 5217 | 1280f7e1c0725d7104be99ec24877ea88d4da07a0afb3767f99013883df1f6b0 |
| tables/in-ref-two-sheets.xlsx | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 5586 | 0e74ab471938d379ee4ef83af1a16873dd08f6d33689aada61d93e02760cb889 |
| tables/in-ref.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 237 | b0d6d439079f7e2e333f4cda031fdb09eb0b1b395c556dfcee9138eea0199489 |
| tables/설비 고장 학습 데이터 (2026년 12월 · 아주 긴 한글 파일 이름을 가진 견본 파일입니다 끝까지 보이나요).csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 303116 | b393eac04193fae195a559664c6a0f0cc3cb4432da4bbbd3b3f2b543985b3aa8 |
| tables/정답있음-20줄.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 712 | 013d9f67dd1fd7dc9576ca1be570206f88ad504e9b5b9b52c40592c54db66725 |
| tables/정답있음-앞셋틀림.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 712 | e01690e786df925e1bc4cb2e68c62454cdd8a86c8985e8dfa71ee0c7b651c463 |
| tables/학습-Torque빠짐.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 253115 | f1708946ee3ef2dd32bc92e0bd678b125837ae32b4e122a98c08b89a34966298 |
| tables/학습-글과빈칸섞임.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 9181 | 347748c718762b8dec032b53f15c506464c808d0948cc1921cac43674976111e |
| tables/학습7-견본입력.csv | 공개 데이터(UCI AI4I 2020, CC BY 4.0)에서 만듦 | 790 | 1536ead5062af26dd1c5d25106887c1f373e072bd612caba75f6ba5bbe3451c8 |
| bad/broken.aasx | 합성 | 19 | 8e25c9a6b87e537f93ca7acc19ffa7b8ba83d5de71b7f86c86b115e9af67ac52 |
| bad/in-cp949-extra-col.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 261 | 7050b2fa69f1303799ed9d94d536f1f217f1aa9464955c3057da39b9c34e606e |
| bad/in-empty.csv | 합성(빈 파일) | 0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| bad/in-header-only.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 100 | 272bbb4afb8863da8ed31c99cd26f8d12852c6b733c9bf08ce9701a11be3b59d |
| bad/in-missing-col.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 195 | 5fefe4ffd48513a5868e38cf13ce686fd2f21b4ce0dd3c9396b3821a714aeaec |
| bad/in-ref.txt | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 237 | b0d6d439079f7e2e333f4cda031fdb09eb0b1b395c556dfcee9138eea0199489 |
| bad/in-reordered.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 231 | e6ad3b5a72c4d088205f2a2566d32db771a2b97cb22b6e6686f904ea2460aadb |
| bad/in-semicolon.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 231 | da24a4182fd13d912b4e472cfa36812c90b7fd0c3c1f381c2cbc7b17e7e48b5d |
| bad/in-text-in-number.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 235 | 349ba117e7f851e534170af787cbba1d0de5f5823fb0446daf49403e9600e836 |
| bad/train-5rows.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 256 | ce053fb52fa69dfe0db15c11b8693528bdb236306bd64f2504514768393ecbd3 |
| bad/train-no-target.csv | 공개 데이터에서 만들거나 지어낸 깨진 견본 | 273099 | fd16a8e2415777cb01c02f0019ddfc81367e8d719f52c235073ebb9667dbaa58 |
| expected/in-big10000.csv | 견본 묶음의 모델을 직접 돌려 만듦 | 237410 | d4958a2cbb3eef4e4ce800fec92d9ea68d101e325a747c9fb66c099f6b84a5d9 |
| expected/in-changed.csv | 견본 묶음의 모델을 직접 돌려 만듦 | 139 | 9b7834060573974804c317cabb04f48f4836e916b5474e32a50a4df6fdc3301e |
| expected/in-ref.csv | 견본 묶음의 모델을 직접 돌려 만듦 | 142 | e6641677a83aff50fb0498dc66290291ef2df4bcfdf65ae5c7c5d5baf4ca7979 |
