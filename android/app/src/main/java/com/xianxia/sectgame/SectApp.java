package com.xianxia.sectgame;

import android.app.Application;
import android.util.Log;


/**
 * 应用级 Application 类。
 *
 * 职责：
 *  1. 初始化 TapTap SDK v4（核心 + 登录 + 合规认证 + 更新唤起）。
 *
 * 说明：所有 SDK 初始化均采用反射方式调用，缺库时自动安全降级，不影响游戏启动。
 */
public class SectApp extends Application {
    public static final String TAG = "SectApp";

    // === TapTap 更新唤起 SDK v4 参数（已填入 TapTap 开发者中心真实值） =================
    // 控制台：https://developer.taptap.cn/ → 游戏服务 → 服务概述 → 查看应用详情
    public static final String TAP_CLIENT_ID = "gjxwmq186e8zse9wno";
    public static final String TAP_CLIENT_TOKEN = "npZkPaoj9xlpk1oil23SWAYq3IVIESZSvnVx9QFz";
    // 应用包名（与 AndroidManifest、TapTap 开发者中心一致）
    public static final String TAP_APP_PACKAGE = "com.xianxia.sectgame";
    // 合规认证初始化参数（JSON 交给 TapTap SDK 的 OptionsAdapter 解析）
    // showSwitchAccount=false：不显示切换账号入口（游戏内自行处理）
    // useAgeRange=true：需要用户授权年龄段（TapTap 审核要求的合规开关）
    private static final String COMPLIANCE_OPTIONS_JSON =
        "{\"showSwitchAccount\":false,\"useAgeRange\":true}";
    // =====================================================================================

    // TapSDK v4 包名前缀（tap-core / tap-update）
    private static final String TAP_PKG = "com.taptap.sdk";

    // TapTap 更新 SDK 是否就绪（类加载成功）
    public static boolean tapUpdateSdkReady = false;

    @Override
    public void onCreate() {
        super.onCreate();
        TapDiag.log("SectApp 启动");

        // 初始化 TapTap SDK v4（反射方式，Maven 依赖缺失时安全降级）
        initTapUpdateSdk();
    }

    /**
     * 初始化 TapTap SDK v4（核心 + 登录 + 更新统一初始化）。
     *
     * 真实调用等价于：
     * <pre>
     *   TapTapSdkOptions options = new TapTapSdkOptions(
     *       TAP_CLIENT_ID,           // clientId
     *       TAP_CLIENT_TOKEN,        // clientToken
     *       TapTapRegion.CN,         // region (0=国内, 1=海外)
     *       "1.0.0",                 // gameVersion (可选)
     *       false                    // enableLog (可选)
     *   );
     *   TapTapSdk.init(context, options);
     * </pre>
     *
     * 如果使用 v4 更新模块单独初始化的实现（TapTapUpdate.init 或独立 Builder），
     * 则在此基础上反射继续调用 CheckForceUpdate（由 MainActivity 延迟触发）。
     */
    private void initTapUpdateSdk() {
        try {
            // v4.10.8 核心类名：TapTapSdk / TapTapSdkOptions / TapTapRegion
            Class<?> sdkCls = Class.forName(TAP_PKG + ".core.TapTapSdk");
            Class<?> optionsCls = Class.forName(TAP_PKG + ".core.TapTapSdkOptions");
            Class<?> regionCls = Class.forName(TAP_PKG + ".core.TapTapRegion");

            // TapTapRegion.CN 是注解接口中的 int 常量字段
            int regionCn = regionCls.getField("CN").getInt(null);

            // 构造 TapTapSdkOptions(clientId, clientToken, region, gameVersion, enableLog)
            Object options = optionsCls.getConstructor(
                String.class, String.class, int.class, String.class, boolean.class
            ).newInstance(
                TAP_CLIENT_ID,
                TAP_CLIENT_TOKEN,
                regionCn,
                "1.0.0",
                false
            );

            // TapTapSdk.init(context, options, 合规模块参数)
            // SDK 内部只认 JSON 字符串（OptionsAdapter 逐字段解析 showSwitchAccount / useAgeRange），
            // 可变参数重载也是把 TapTapComplianceOptions.toString() 的结果交给同一个入口。
            // 这里直接传 JSON，绕开 kotlinx.serialization（Release 包被裁剪时会抛异常导致静默退回普通初始化）。
            boolean complianceInited = false;
            try {
                sdkCls.getMethod("init", android.content.Context.class, optionsCls, String[].class)
                    .invoke(null, this, options, new String[]{COMPLIANCE_OPTIONS_JSON});
                complianceInited = true;
                Log.i(TAG, "TapTap SDK 已完成合规初始化（useAgeRange=true）");
                TapDiag.log("合规初始化成功");
            } catch (NoSuchMethodException e) {
                Log.w(TAG, "未找到 init(Context, options, String[]) 重载，合规功能不可用");
                TapDiag.log("合规初始化失败：无 String[] init 重载");
            } catch (Throwable t) {
                Log.w(TAG, "合规参数初始化失败，回退到普通初始化: " + t.getMessage());
                TapDiag.log("合规初始化失败：" + t);
            }
            if (!complianceInited) {
                sdkCls.getMethod("init", android.content.Context.class, optionsCls)
                    .invoke(null, this, options);
            }

            // 注册合规回调（实名结果 / 时段限制 / 年龄段）
            boolean complianceReady = TapComplianceBridge.registerCallback(this);
            TapDiag.log("合规回调注册=" + complianceReady);
            if (complianceInited && complianceReady) {
                TapComplianceBridge.markInitialized();
            }

            tapUpdateSdkReady = true;
            Log.i(TAG, "TapTap SDK v4 核心+登录+更新已统一初始化（ClientId=" + TAP_CLIENT_ID + "）");
            return;
        } catch (ClassNotFoundException ignored) {
            Log.w(TAG, "TapTap SDK v4 核心类未找到（未引入 tap-core 依赖？）");
        } catch (Throwable t) {
            Log.w(TAG, "TapTap SDK v4 核心初始化失败: " + t.getMessage());
        }

        // 降级：尝试更新模块独立初始化（仅用于更新唤起，不影响登录）
        try {
            Class<?> updateCls = Class.forName(TAP_PKG + ".update.TapTapUpdate");
            try {
                // init(Context, String clientId, String clientToken)
                updateCls.getMethod("init", android.content.Context.class, String.class, String.class)
                    .invoke(null, this, TAP_CLIENT_ID, TAP_CLIENT_TOKEN);
                tapUpdateSdkReady = true;
                Log.i(TAG, "TapTap 更新 SDK 独立初始化成功");
                return;
            } catch (NoSuchMethodException ignored2) { }

            try {
                // init(Context, String clientId, String clientToken, boolean isCn)
                updateCls.getMethod("init", android.content.Context.class, String.class, String.class, boolean.class)
                    .invoke(null, this, TAP_CLIENT_ID, TAP_CLIENT_TOKEN, true);
                tapUpdateSdkReady = true;
                Log.i(TAG, "TapTap 更新 SDK 独立初始化（四参数重载）成功");
                return;
            } catch (NoSuchMethodException ignored3) { }

            Log.w(TAG, "TapTap 更新 SDK 初始化方法签名不匹配，已跳过");
        } catch (ClassNotFoundException e) {
            Log.w(TAG, "TapTap 更新 SDK 未找到（未引入 tap-update 依赖？），更新唤起功能不可用。"
                + " 请确认 build.gradle 中 TAP_UPDATE_ENABLED=true 并联网拉取依赖。");
        } catch (Throwable t) {
            Log.w(TAG, "TapTap 更新 SDK 初始化异常: " + t.getMessage());
        }
    }
}
