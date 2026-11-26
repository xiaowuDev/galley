# Galley 移动阅读端

Android 和 iOS 共用网页的阅读组件。安装包带有打包时已发布的文章、关于页和正文引用的站内图片。

在项目根目录安装依赖，然后在 `mobile` 目录运行：

```sh
npm ci
npm run build
```

打包读取项目的 `data/galley.db`，也可以用 `GALLEY_DATA_DIR` 指向其他数据目录。线上站点部署完成后，执行 `GALLEY_MOBILE_SITE_URL=https://stufficode.com npm run build`，App 的导航会增加「在线站点」。它在系统提供的应用内浏览器里打开实时网站。更新离线文章时重新打包。

Android 工程在 `android/`，运行 `./gradlew :app:assembleDebug` 可生成自用 APK。iOS 工程在 `ios/App/App.xcodeproj`，选择 App target 和自己的签名团队，通过 Archive 导出注册设备可安装的 IPA。
