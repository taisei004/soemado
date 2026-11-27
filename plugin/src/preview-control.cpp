// SPDX-License-Identifier: GPL-2.0-or-later
#include <obs-module.h>
#include <obs-frontend-api.h>
#include <graphics/matrix4.h>
#include <QAction>
#include <QApplication>
#include <QInputDialog>
#include <QMouseEvent>
#include <QKeyEvent>
#include <QMessageBox>
#include <QPointer>
#include <QTimer>
#include <QWidget>
#include <QUrl>
#include <QUrlQuery>
#include <algorithm>
#include <cmath>
#include <cstring>
#include "preview-geometry.h"

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE("pt02-preview-control", "en-US")

// The first prototype deliberately supports fit-to-window preview only.
// It intercepts Qt events in the actual OBS preview, not a replacement dock.
class PreviewControl final : public QObject {
public:
    QAction *mode = nullptr;
    QAction *choose = nullptr;
    QString targetName;
    obs_source_t *heldSource = nullptr;
    obs_source_t *heldScene = nullptr;
    matrix4 heldInverse{};
    obs_mouse_event last{};

    PreviewControl() {
        mode = static_cast<QAction *>(obs_frontend_add_tools_menu_qaction("そえまど：プレビュー操作モード"));
        choose = static_cast<QAction *>(obs_frontend_add_tools_menu_qaction("そえまど：操作するソースを選ぶ"));
        mode->setCheckable(true);
        mode->setChecked(false);
        connect(mode, &QAction::toggled, this, [this](bool enabled) {
            if (!enabled) { release(); return; }
            if (obs_frontend_preview_program_mode_active()) {
                mode->setChecked(false);
                QMessageBox::information(mainWindow(), "そえまど", "初回試作はスタジオモードをOFFにして使ってください。");
                return;
            }
            obs_source_t *scene = obs_frontend_get_current_scene();
            Target target = findTarget(scene);
            if (scene) obs_source_release(scene);
            if (!target.source) {
                mode->setChecked(false);
                QMessageBox::information(mainWindow(), "そえまど", "現在のシーン内のモニターを指定できません。\n「操作するソースを選ぶ」でそえまどのブラウザソースを選択してください。\n回転・切り抜き・グループ内の配置は初回試作では対象外です。");
            }
            if (target.source) obs_source_release(target.source);
        });
        connect(choose, &QAction::triggered, this, [this]() {
            mode->setChecked(false);
            QStringList names;
            obs_enum_sources([](void *data, obs_source_t *source) {
                if (isMonitor(source)) static_cast<QStringList *>(data)->append(QString::fromUtf8(obs_source_get_name(source)));
                return true;
            }, &names);
            if (names.isEmpty()) { QMessageBox::information(mainWindow(), "そえまど", "そえまどのURLを設定したブラウザソースがありません。"); return; }
            bool ok = false;
            const QString name = QInputDialog::getItem(mainWindow(), "そえまど", "操作するモニター", names,
                std::max(0, static_cast<int>(names.indexOf(targetName))), false, &ok);
            if (ok) targetName = name;
        });
        qApp->installEventFilter(this);
        obs_frontend_add_event_callback(frontendEvent, this);
    }
    ~PreviewControl() override {
        obs_frontend_remove_event_callback(frontendEvent, this);
        qApp->removeEventFilter(this);
        release();
        delete mode; delete choose;
    }

private:
    struct Target { obs_source_t *source = nullptr; matrix4 inverse{}; int matches = 0; QString name; };
    static QWidget *mainWindow() { return static_cast<QWidget *>(obs_frontend_get_main_window()); }
    static bool isMonitor(obs_source_t *source) {
        const char *id = obs_source_get_unversioned_id(source);
        if (!id || strcmp(id, "browser_source") != 0) return false;
        obs_data_t *settings = obs_source_get_settings(source);
        const QString url = QString::fromUtf8(obs_data_get_string(settings, "url"));
        obs_data_release(settings);
        if (url == "http://127.0.0.1:8020/monitor.html" || url == "http://localhost:8020/monitor.html") return true;
        const QUrl parsed(url);
        const QUrlQuery fragment(parsed.fragment());
        // Keep the original local source working, and explicitly identify hosted
        // soemado monitors. Credentials remain in the fragment, not server logs.
        return parsed.isValid() && parsed.scheme() == "https" && !parsed.host().isEmpty() &&
            parsed.path() == "/monitor.html" && fragment.queryItemValue("soemado") == "2" &&
            fragment.queryItemValue("p").size() == 36 && fragment.queryItemValue("key").size() == 64;
    }
    Target findTarget(obs_source_t *sceneSource) const {
        Target result; result.name = targetName;
        obs_scene_t *scene = sceneSource ? obs_scene_from_source(sceneSource) : nullptr;
        if (!scene) return result;
        obs_scene_enum_items(scene, [](obs_scene_t *, obs_sceneitem_t *item, void *data) {
            auto &target = *static_cast<Target *>(data);
            obs_source_t *source = obs_sceneitem_get_source(item);
            if (!obs_sceneitem_visible(item) || !isMonitor(source)) return true;
            if (!target.name.isEmpty() && target.name != QString::fromUtf8(obs_source_get_name(source))) return true;
            obs_sceneitem_crop crop{}; obs_sceneitem_get_crop(item, &crop);
            if (obs_sceneitem_get_rot(item) != 0 || crop.left || crop.right || crop.top || crop.bottom ||
                obs_sceneitem_get_bounds_type(item) != OBS_BOUNDS_NONE) return true;
            matrix4 transform{}; obs_sceneitem_get_draw_transform(item, &transform);
            matrix4 inverse{};
            if (!matrix4_inv(&inverse, &transform)) return true;
            ++target.matches;
            if (target.source) obs_source_release(target.source);
            target.source = obs_source_get_ref(source); target.inverse = inverse;
            return true;
        }, &result);
        if (result.matches != 1 && result.source) { obs_source_release(result.source); result.source = nullptr; }
        return result;
    }
    static void frontendEvent(enum obs_frontend_event event, void *data) {
        if (event == OBS_FRONTEND_EVENT_SCENE_CHANGED || event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGING ||
            event == OBS_FRONTEND_EVENT_STUDIO_MODE_ENABLED || event == OBS_FRONTEND_EVENT_STUDIO_MODE_DISABLED) {
            auto *self = static_cast<PreviewControl *>(data);
            QTimer::singleShot(0, self, [self]() { self->mode->setChecked(false); self->release(); });
        }
    }
    void release() {
        if (heldSource) {
            obs_source_send_mouse_click(heldSource, &last, MOUSE_LEFT, true, 1);
            obs_source_send_mouse_move(heldSource, &last, true);
            obs_source_release(heldSource); heldSource = nullptr;
        }
        if (heldScene) { obs_source_release(heldScene); heldScene = nullptr; }
    }
    static bool scenePoint(QWidget *preview, QWidget *origin, const QPointF &point, vec3 &output, bool outside) {
        obs_video_info info{};
        if (!obs_get_video_info(&info) || !info.base_width || !info.base_height || preview->width() <= 0 || preview->height() <= 0) return false;
        const QPointF p = QPointF(origin->mapTo(preview, QPoint(0, 0))) + point;
        const qreal ratio = preview->devicePixelRatioF();
        const QSize pixels = preview->size() * ratio;
        const auto viewport = pt03::fitPreview(pixels.width(), pixels.height(), int(info.base_width), int(info.base_height));
        double x, y;
        if (!pt03::previewToCanvas(viewport, p.x() * ratio, p.y() * ratio,
                                  int(info.base_width), int(info.base_height), outside, x, y)) return false;
        vec3_set(&output, float(x), float(y), 0); return true;
    }
    static obs_mouse_event sourcePoint(const vec3 &point, const matrix4 &inverse, bool down) {
        vec3 local{}; vec3_transform(&local, &point, &inverse);
        obs_mouse_event event{}; event.x = int(std::lround(local.x)); event.y = int(std::lround(local.y));
        event.modifiers = down ? INTERACT_MOUSE_LEFT : 0; return event;
    }
    bool eventFilter(QObject *object, QEvent *event) override {
        if (!mode->isChecked()) return false;
        const auto type = event->type();
        if (type == QEvent::ApplicationDeactivate) { mode->setChecked(false); return false; }
        if (type == QEvent::KeyPress && static_cast<QKeyEvent *>(event)->key() == Qt::Key_Escape) {
            mode->setChecked(false); return true;
        }
        if (type != QEvent::MouseButtonPress && type != QEvent::MouseButtonRelease &&
            type != QEvent::MouseButtonDblClick && type != QEvent::MouseMove) return false;
        auto *widget = qobject_cast<QWidget *>(object);
        QWidget *preview = mainWindow()->findChild<QWidget *>("preview");
        if (!widget || !preview || (widget != preview && !preview->isAncestorOf(widget))) {
            if (heldSource && type == QEvent::MouseButtonRelease && static_cast<QMouseEvent *>(event)->button() == Qt::LeftButton) release();
            return false;
        }
        if (obs_frontend_preview_program_mode_active()) { mode->setChecked(false); return true; }
        auto *mouse = static_cast<QMouseEvent *>(event);
        // While enabled, consume canvas mouse events so OBS cannot move scene items.
        if (type != QEvent::MouseMove && mouse->button() != Qt::LeftButton) return true;
        vec3 point{};
        if (!scenePoint(preview, widget, mouse->position(), point, heldSource != nullptr)) return true;
        if (type == QEvent::MouseButtonPress || type == QEvent::MouseButtonDblClick) {
            release();
            obs_source_t *scene = obs_frontend_get_current_scene();
            Target target = findTarget(scene);
            if (!target.source) { if (scene) obs_source_release(scene); return true; }
            last = sourcePoint(point, target.inverse, true);
            if (last.x < 0 || last.y < 0 || last.x >= int(obs_source_get_width(target.source)) || last.y >= int(obs_source_get_height(target.source))) {
                obs_source_release(target.source); obs_source_release(scene); return true;
            }
            heldSource = target.source; heldScene = scene; heldInverse = target.inverse;
            obs_source_send_focus(heldSource, true);
            obs_source_send_mouse_move(heldSource, &last, false);
            obs_source_send_mouse_click(heldSource, &last, MOUSE_LEFT, false, 1);
        } else if (heldSource) {
            last = sourcePoint(point, heldInverse, type == QEvent::MouseMove);
            obs_source_send_mouse_move(heldSource, &last, false);
            if (type == QEvent::MouseButtonRelease) release();
        }
        return true;
    }
};

static PreviewControl *controller = nullptr;
bool obs_module_load(void) { return true; }
void obs_module_post_load(void) {
    obs_queue_task(OBS_TASK_UI, [](void *) { controller = new PreviewControl; }, nullptr, true);
}
void obs_module_unload(void) {
    obs_queue_task(OBS_TASK_UI, [](void *) { delete controller; controller = nullptr; }, nullptr, true);
}
