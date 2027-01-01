import type { AppLang } from './types.ts';

export interface UiStrings {
  appName: string;
  tagline: string;
  proBadge: string;
  proUnlocked: string;
  freeRemaining: string;
  langLabel: string;
  tabCompress: string;
  tabConvert: string;
  tabExif: string;
  tabVault: string;
  sampleTitle: string;
  pickPhotos: string;
  reloadSamples: string;
  activePhoto: string;
  photosLoaded: string;
  targetKbTitle: string;
  quickPresets: string;
  customKbLabel: string;
  proTag: string;
  outputFmtLabel: string;
  compressOneBtn: string;
  compressBatchBtn: string;
  beforeLabel: string;
  afterLabel: string;
  savedLabel: string;
  hitTargetBadge: string;
  compareSplit: string;
  compareToggle: string;
  showingBefore: string;
  showingAfter: string;
  exportSaveBtn: string;
  exportZipBtn: string;
  convertTitle: string;
  convertSub: string;
  resizePresetsLabel: string;
  widthLabel: string;
  heightLabel: string;
  lockAspectLabel: string;
  qualityLabel: string;
  convertApplyBtn: string;
  convertBatchZipBtn: string;
  presetHd: string;
  presetSocial: string;
  presetWeb: string;
  presetPassport: string;
  exifTitle: string;
  exifGpsWarning: string;
  exifCleanBanner: string;
  exifCamera: string;
  exifLens: string;
  exifDate: string;
  exifDims: string;
  exifColor: string;
  exifGpsCoords: string;
  exifTagsCount: string;
  exifExposure: string;
  exifNone: string;
  stripExifBtn: string;
  stripResultNote: string;
  vaultTitle: string;
  vaultEmpty: string;
  vaultLimitHint: string;
  savePhotosBtn: string;
  shareBtn: string;
  deleteBtn: string;
  paywallTitle: string;
  paywallSub: string;
  paywallFeatures: string[];
  buyProBtn: string;
  restoreProBtn: string;
  laterBtn: string;
  toastCompressed: string;
  toastBatchDone: string;
  toastConverted: string;
  toastExifStripped: string;
  toastSavedVault: string;
  toastSavedPhotos: string;
  toastZipExported: string;
  toastProUnlocked: string;
  toastNoRestore: string;
  toastPhotosAdded: string;
  toastBatchProHint: string;
  toastCustomKbProHint: string;
  toastFreeLimitHint: string;
}

export const STRINGS: Record<AppLang, UiStrings> = {
  en: {
    appName: 'PicSlim',
    tagline: '100% Offline Photo Compressor & Privacy Studio',
    proBadge: '✨ Pro',
    proUnlocked: '✓ Pro',
    freeRemaining: 'Free exports left',
    langLabel: 'EN',
    tabCompress: 'Target KB',
    tabConvert: 'Convert',
    tabExif: 'EXIF Privacy',
    tabVault: 'Vault',
    sampleTitle: 'Photo Queue',
    pickPhotos: '+ Add Photos (HEIC/JPG/PNG/WebP)',
    reloadSamples: 'Reset Samples',
    activePhoto: 'Active',
    photosLoaded: 'photos queued',
    targetKbTitle: 'Binary-Search Target-KB Compressor',
    quickPresets: 'Quick Size Limits',
    customKbLabel: 'Custom Target Size (Pro: 20–5000 KB)',
    proTag: 'PRO',
    outputFmtLabel: 'Output Format',
    compressOneBtn: 'Compress Active Photo',
    compressBatchBtn: 'Batch Compress All',
    beforeLabel: 'Before',
    afterLabel: 'After',
    savedLabel: 'saved',
    hitTargetBadge: 'Target KB Reached',
    compareSplit: 'Side-by-Side',
    compareToggle: 'Tap Toggle',
    showingBefore: 'Viewing Original (Tap to switch)',
    showingAfter: 'Viewing Compressed (Tap to switch)',
    exportSaveBtn: 'Save & Export Clean Photo',
    exportZipBtn: 'Download Batch .ZIP',
    convertTitle: 'Offline Format Converter & Resizer',
    convertSub: 'Decode HEIC, HEIF, WebP, PNG, JPG locally and export exact pixel dimensions.',
    resizePresetsLabel: 'Quick Pixel Presets',
    widthLabel: 'Width (px)',
    heightLabel: 'Height (px)',
    lockAspectLabel: 'Lock Aspect Ratio',
    qualityLabel: 'Export Quality',
    convertApplyBtn: 'Convert & Export Photo',
    convertBatchZipBtn: 'Batch Convert to .ZIP',
    presetHd: '1920px HD',
    presetSocial: '1080px Social',
    presetWeb: '800×600 Web',
    presetPassport: 'Passport 600px',
    exifTitle: 'EXIF & GPS Privacy Inspector',
    exifGpsWarning: 'GPS Location & Camera Metadata Detected — Sharing this photo reveals your location!',
    exifCleanBanner: '100% Privacy Clean — Zero GPS coordinates & zero EXIF camera tags.',
    exifCamera: 'Camera Model',
    exifLens: 'Lens / Optics',
    exifDate: 'Timestamp',
    exifDims: 'Dimensions',
    exifColor: 'Color Space',
    exifGpsCoords: 'GPS Location',
    exifTagsCount: 'EXIF / TIFF Tags',
    exifExposure: 'Exposure',
    exifNone: 'None (Removed)',
    stripExifBtn: 'Strip 100% GPS & EXIF Metadata',
    stripResultNote: 'Creates a fresh pixel-only binary with 0 EXIF/GPS tags and saves it to Vault.',
    vaultTitle: 'Offline Compressed Vault',
    vaultEmpty: 'No exported photos or .ZIP archives yet. Compress, convert, or strip EXIF to save here.',
    vaultLimitHint: 'Free Vault holds up to 3 items. Upgrade to Pro for unlimited offline storage.',
    savePhotosBtn: 'Save to Photos',
    shareBtn: 'Share / Save File',
    deleteBtn: 'Delete',
    paywallTitle: 'PicSlim Studio Pro',
    paywallSub: 'One-time lifetime unlock. Zero subscriptions, 100% offline on device.',
    paywallFeatures: [
      '✓ Unlimited unwatermarked photo exports & Vault archive',
      '✓ Batch compress & convert up to 30 photos at once',
      '✓ Custom exact-KB slider (20–5000 KB) & < 100 KB ultra-slim mode',
      '✓ One-tap batch .ZIP archive packaging for instant sharing'
    ],
    buyProBtn: 'Unlock Forever',
    restoreProBtn: 'Restore Purchase',
    laterBtn: 'Maybe Later',
    toastCompressed: 'Compressed to target size!',
    toastBatchDone: 'Batch compression complete!',
    toastConverted: 'Converted & exported to Vault!',
    toastExifStripped: '100% GPS & EXIF metadata stripped!',
    toastSavedVault: 'Saved to Offline Vault!',
    toastSavedPhotos: 'Saved directly to Photos!',
    toastZipExported: 'Batch .ZIP archive exported!',
    toastProUnlocked: 'PicSlim Studio Pro unlocked forever!',
    toastNoRestore: 'No previous purchase found.',
    toastPhotosAdded: 'Photos loaded locally!',
    toastBatchProHint: 'Batch processing (up to 30 photos) requires Studio Pro.',
    toastCustomKbProHint: 'Custom KB slider & < 100 KB require Studio Pro.',
    toastFreeLimitHint: '3 free exports used. Unlock Pro forever for $1.99!'
  },
  'zh-Hans': {
    appName: 'PicSlim',
    tagline: '纯离线指定KB照片压缩与隐私去水印工作室',
    proBadge: '✨ 专业版',
    proUnlocked: '✓ 专业版',
    freeRemaining: '免费导出剩余',
    langLabel: '简',
    tabCompress: '指定KB压缩',
    tabConvert: '格式缩放',
    tabExif: 'EXIF隐私',
    tabVault: '本地文件库',
    sampleTitle: '待处理照片队列',
    pickPhotos: '+ 导入照片 (HEIC/JPG/PNG/WebP)',
    reloadSamples: '恢复示例照片',
    activePhoto: '当前',
    photosLoaded: '张照片已就绪',
    targetKbTitle: '二分搜索指定 KB 智能压缩',
    quickPresets: '常用大小限制预设',
    customKbLabel: '自定义精确 KB 滑块 (专业版: 20–5000 KB)',
    proTag: '专业版',
    outputFmtLabel: '输出格式',
    compressOneBtn: '压缩当前照片',
    compressBatchBtn: '批量压缩全部照片',
    beforeLabel: '压缩前',
    afterLabel: '压缩后',
    savedLabel: '已省',
    hitTargetBadge: '已精确压至目标大小以内',
    compareSplit: '左右对比',
    compareToggle: '点击切换',
    showingBefore: '当前：原图（点击切换对比）',
    showingAfter: '当前：压缩后（点击切换对比）',
    exportSaveBtn: '保存并导出纯净照片',
    exportZipBtn: '打包导出 .ZIP 压缩包',
    convertTitle: '离线格式互转与像素裁剪',
    convertSub: '本地解码 HEIC / HEIF / WebP / PNG / JPG 并按精确像素导出。',
    resizePresetsLabel: '常用像素预设',
    widthLabel: '宽度 (px)',
    heightLabel: '高度 (px)',
    lockAspectLabel: '锁定原图宽高比',
    qualityLabel: '导出画质',
    convertApplyBtn: '转换并导出当前照片',
    convertBatchZipBtn: '批量转换打包 .ZIP',
    presetHd: '1920px 高清',
    presetSocial: '1080px 社交',
    presetWeb: '800×600 网页',
    presetPassport: '600px 证件照',
    exifTitle: 'EXIF 与 GPS 隐私体检',
    exifGpsWarning: '检测到真实 GPS 定位与拍摄设备信息 — 直接发送原图将暴露位置隐私！',
    exifCleanBanner: '100% 隐私纯净 — 零 GPS 坐标与零相机 EXIF 标签。',
    exifCamera: '相机型号',
    exifLens: '镜头参数',
    exifDate: '拍摄时间',
    exifDims: '图像分辨率',
    exifColor: '色彩空间',
    exifGpsCoords: 'GPS 经纬度',
    exifTagsCount: 'EXIF / TIFF 标签数',
    exifExposure: '曝光参数',
    exifNone: '无（已彻底抹除）',
    stripExifBtn: '一键彻底抹除 100% GPS 与 EXIF',
    stripResultNote: '重新生成零元数据纯净图片二进制并存入本地文件库。',
    vaultTitle: '离线成果文件库',
    vaultEmpty: '暂无导出成果。完成压缩、格式转换或隐私抹除后将自动保存于此。',
    vaultLimitHint: '免费版文件库最多保留 3 条记录，升级专业版享无限保存。',
    savePhotosBtn: '存入系统相册',
    shareBtn: '分享 / 存文件',
    deleteBtn: '删除',
    paywallTitle: 'PicSlim 专业版',
    paywallSub: '$1.99 一次性永久买断，无按周/按月订阅，纯离线本机运行。',
    paywallFeatures: [
      '✓ 无限次无水印高清导出与无限文件库存储',
      '✓ 一键批量压缩/转换最多 30 张照片',
      '✓ 解锁自定义精确 KB 滑块 (20–5000 KB) 与 < 100 KB 极限压缩',
      '✓ 多图处理结果一键打包生成 .ZIP 压缩包'
    ],
    buyProBtn: '永久解锁',
    restoreProBtn: '恢复购买',
    laterBtn: '暂不升级',
    toastCompressed: '已智能压缩至目标体积以内！',
    toastBatchDone: '批量压缩全部完成！',
    toastConverted: '格式转换并保存到文件库！',
    toastExifStripped: '已 100% 抹除 GPS 与 EXIF 隐私！',
    toastSavedVault: '已保存至离线文件库！',
    toastSavedPhotos: '已保存到系统相册！',
    toastZipExported: '已导出批量 .ZIP 压缩包！',
    toastProUnlocked: '已永久解锁 PicSlim 专业版！',
    toastNoRestore: '未检测到可恢复的购买记录。',
    toastPhotosAdded: '照片已本地加载完成！',
    toastBatchProHint: '批量处理多张照片需解锁专业版。',
    toastCustomKbProHint: '自定义精确 KB 与 < 100 KB 模式需解锁专业版。',
    toastFreeLimitHint: '3 次免费导出额度已用完，欢迎 $1.99 永久解锁！'
  },
  'zh-Hant': {
    appName: 'PicSlim',
    tagline: '100% 離線指定KB照片壓縮與隱私去標籤工作室',
    proBadge: '✨ 專業版',
    proUnlocked: '✓ 專業版',
    freeRemaining: '免費匯出剩餘',
    langLabel: '繁',
    tabCompress: '指定KB壓縮',
    tabConvert: '格式縮放',
    tabExif: 'EXIF隱私',
    tabVault: '本機檔案庫',
    sampleTitle: '待處理相片佇列',
    pickPhotos: '+ 匯入相片 (HEIC/JPG/PNG/WebP)',
    reloadSamples: '重設範例相片',
    activePhoto: '目前',
    photosLoaded: '張相片已就緒',
    targetKbTitle: '二分搜尋指定 KB 智慧壓縮',
    quickPresets: '常用檔案大小預設',
    customKbLabel: '自訂精確 KB 滑桿 (專業版: 20–5000 KB)',
    proTag: '專業版',
    outputFmtLabel: '輸出格式',
    compressOneBtn: '壓縮目前相片',
    compressBatchBtn: '批次壓縮全部相片',
    beforeLabel: '壓縮前',
    afterLabel: '壓縮後',
    savedLabel: '已省',
    hitTargetBadge: '已精確壓縮至目標大小內',
    compareSplit: '並排對比',
    compareToggle: '點擊切換',
    showingBefore: '目前：原圖（點擊切換對比）',
    showingAfter: '目前：壓縮後（點擊切換對比）',
    exportSaveBtn: '儲存並匯出純淨相片',
    exportZipBtn: '打包匯出 .ZIP 壓縮檔',
    convertTitle: '離線格式互轉與像素調整',
    convertSub: '於本機解碼 HEIC / HEIF / WebP / PNG / JPG 並依精確像素匯出。',
    resizePresetsLabel: '常用像素預設',
    widthLabel: '寬度 (px)',
    heightLabel: '高度 (px)',
    lockAspectLabel: '鎖定原始長寬比',
    qualityLabel: '匯出畫質',
    convertApplyBtn: '轉換並匯出目前相片',
    convertBatchZipBtn: '批次轉換打包 .ZIP',
    presetHd: '1920px 高清',
    presetSocial: '1080px 社群',
    presetWeb: '800×600 網頁',
    presetPassport: '600px 證件照',
    exifTitle: 'EXIF 與 GPS 隱私檢查',
    exifGpsWarning: '偵測到 GPS 定位與相機中繼資料 — 直接分享原圖可能洩漏位置資訊！',
    exifCleanBanner: '100% 隱私純淨 — 零 GPS 座標與零相機 EXIF 標籤。',
    exifCamera: '相機型號',
    exifLens: '鏡頭參數',
    exifDate: '拍攝時間',
    exifDims: '影像解析度',
    exifColor: '色彩空間',
    exifGpsCoords: 'GPS 經緯度',
    exifTagsCount: 'EXIF / TIFF 標籤數',
    exifExposure: '曝光參數',
    exifNone: '無（已徹底移除）',
    stripExifBtn: '一鍵徹底清除 100% GPS 與 EXIF',
    stripResultNote: '重新產生零中繼資料純淨圖檔並儲存至本機檔案庫。',
    vaultTitle: '離線成果檔案庫',
    vaultEmpty: '尚無匯出成果。完成壓縮、格式轉換或清除隱私標籤後將顯示於此。',
    vaultLimitHint: '免費版檔案庫最多保留 3 筆紀錄，升級專業版享無限儲存。',
    savePhotosBtn: '儲存至相簿',
    shareBtn: '分享 / 存檔案',
    deleteBtn: '刪除',
    paywallTitle: 'PicSlim 專業版',
    paywallSub: '$1.99 一次性永久買斷，絕無訂閱扣款，純離線本機執行。',
    paywallFeatures: [
      '✓ 無限次無浮水印高畫質匯出與無限檔案庫儲存',
      '✓ 一次批次壓縮與轉換最多 30 張相片',
      '✓ 解鎖自訂精確 KB 滑桿 (20–5000 KB) 與 < 100 KB 極限壓縮',
      '✓ 多張處理成果一鍵打包產生 .ZIP 壓縮檔'
    ],
    buyProBtn: '永久解鎖',
    restoreProBtn: '恢復購買',
    laterBtn: '稍後再說',
    toastCompressed: '已智慧壓縮至目標大小以內！',
    toastBatchDone: '批次壓縮全部完成！',
    toastConverted: '格式轉換並已存至檔案庫！',
    toastExifStripped: '已 100% 清除 GPS 與 EXIF 隱私標籤！',
    toastSavedVault: '已儲存至離線檔案庫！',
    toastSavedPhotos: '已儲存至系統相簿！',
    toastZipExported: '已匯出批次 .ZIP 壓縮檔！',
    toastProUnlocked: '已永久解鎖 PicSlim 專業版！',
    toastNoRestore: '找不到先前的購買紀錄。',
    toastPhotosAdded: '相片已於本機載入完成！',
    toastBatchProHint: '批次處理多張相片需解鎖專業版。',
    toastCustomKbProHint: '自訂精確 KB 與 < 100 KB 模式需解鎖專業版。',
    toastFreeLimitHint: '3 次免費匯出額度已用畢，歡迎 $1.99 永久解鎖！'
  }
};
