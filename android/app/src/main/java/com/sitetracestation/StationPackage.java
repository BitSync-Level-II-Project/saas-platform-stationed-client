package com.sitetracestation;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.util.Size;
import android.view.View;
import android.view.ViewGroup;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.module.annotations.ReactModule;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.uimanager.ViewManager;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

public final class StationPackage implements ReactPackage {
  private final Rig rig = new Rig();

  @Override
  public List<NativeModule> createNativeModules(ReactApplicationContext context) {
    return Collections.singletonList(new StationKit(context, rig));
  }

  @Override
  public List<ViewManager> createViewManagers(ReactApplicationContext context) {
    return Collections.singletonList(new PreviewManager(rig));
  }

  // Only the currently attached foreground preview owns the camera. No background service.
  private static final class Rig {
    PreviewView view;
    ProcessCameraProvider provider;
    ImageCapture camera;
    Preview preview;
    boolean binding;

    void release() {
      if (provider != null && preview != null && camera != null) provider.unbind(preview, camera);
      camera = null;
      preview = null;
      provider = null;
      view = null;
      binding = false;
    }

    void bind(PreviewView target, ThemedReactContext context) {
      if (binding || camera != null || view != target || !target.isAttachedToWindow()) return;
      binding = true;
      ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(context);
      future.addListener(
          () -> {
            if (view != target) return;
            try {
              Activity owner = context.getCurrentActivity();
              if (!(owner instanceof LifecycleOwner) || !target.isAttachedToWindow()) return;
              provider = future.get();
              Preview p = new Preview.Builder().build();
              p.setSurfaceProvider(target.getSurfaceProvider());
              ImageCapture cap =
                  new ImageCapture.Builder()
                      .setTargetResolution(new Size(1280, 960))
                      .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                      .setFlashMode(ImageCapture.FLASH_MODE_OFF)
                      .build();
              provider.bindToLifecycle(
                  (LifecycleOwner) owner, CameraSelector.DEFAULT_BACK_CAMERA, p, cap);
              preview = p;
              camera = cap;
            } catch (Exception ignored) {
              camera = null;
            } finally {
              binding = false;
            }
          },
          ContextCompat.getMainExecutor(context));
    }
  }

  @ReactModule(name = "StationPreview")
  public static final class PreviewManager extends SimpleViewManager<PreviewView> {
    private final Rig rig;

    PreviewManager(Rig rig) {
      this.rig = rig;
    }

    @Override
    public String getName() {
      return "StationPreview";
    }

    @Override
    protected PreviewView createViewInstance(ThemedReactContext context) {
      PreviewView view = new PreviewView(context);
      view.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
      view.setScaleType(PreviewView.ScaleType.FIT_CENTER);
      // CameraX adds its TextureView after React Native has laid out the preview.
      // ReactViewGroup stops requestLayout(), leaving the new surface at 0 x 0.
      view.setOnHierarchyChangeListener(
          new ViewGroup.OnHierarchyChangeListener() {
            @Override
            public void onChildViewAdded(View parent, View child) {
              view.post(
                  () -> {
                    if (!view.isAttachedToWindow() || child.getParent() != view) return;
                    int width = view.getWidth(), height = view.getHeight();
                    if (width == 0 || height == 0) return;
                    view.measure(
                        View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
                    view.layout(view.getLeft(), view.getTop(), view.getRight(), view.getBottom());
                  });
            }

            @Override
            public void onChildViewRemoved(View parent, View child) {}
          });
      view.addOnAttachStateChangeListener(
          new View.OnAttachStateChangeListener() {
            public void onViewAttachedToWindow(View v) {
              rig.release();
              rig.view = view;
              rig.bind(view, context);
            }

            public void onViewDetachedFromWindow(View v) {
              if (rig.view == v) rig.release();
            }
          });
      return view;
    }

    @Override
    public void onDropViewInstance(PreviewView view) {
      if (rig.view == view) rig.release();
      super.onDropViewInstance(view);
    }
  }

  @ReactModule(name = "StationKit")
  public static final class StationKit extends ReactContextBaseJavaModule {
    private final Rig rig;
    private final StationDatabase db;
    private final ExecutorService storage = Executors.newSingleThreadExecutor();
    private final ExecutorService network = Executors.newSingleThreadExecutor();

    StationKit(ReactApplicationContext context, Rig rig) {
      super(context);
      this.rig = rig;
      this.db = new StationDatabase(context);
    }

    @Override
    public String getName() {
      return "StationKit";
    }

    private interface Work {
      Object run() throws Exception;
    }

    private void local(Promise promise, Work task) {
      storage.execute(
          () -> {
            try {
              promise.resolve(task.run());
            } catch (Exception e) {
              promise.reject("STORE", "Could not use station storage");
            }
          });
    }

    @ReactMethod
    public void uuid(Promise p) {
      p.resolve(UUID.randomUUID().toString());
    }

    @ReactMethod
    public void read(Promise p) {
      local(p, db::read);
    }

    @ReactMethod
    public void write(String json, Promise p) {
      local(
          p,
          () -> {
            db.write(json);
            return null;
          });
    }

    @ReactMethod
    public void times(String id, Promise p) {
      local(p, () -> db.times(id));
    }

    @ReactMethod
    public void purge(String id, Promise p) {
      local(
          p,
          () -> {
            db.purge(id);
            return null;
          });
    }

    @ReactMethod
    public void take(String id, double index, Promise p) {
      int slot = (int) index;
      ContextCompat.getMainExecutor(getReactApplicationContext())
          .execute(
              () -> {
                try {
                  Activity current = getReactApplicationContext().getCurrentActivity();
                  PreviewView view = rig.view;
                  if (view == null
                      || !view.isShown()
                      || !(current instanceof LifecycleOwner)
                      || !((LifecycleOwner) current)
                          .getLifecycle()
                          .getCurrentState()
                          .isAtLeast(Lifecycle.State.RESUMED)) {
                    p.reject("CAMERA", "Station is not visible");
                    return;
                  }
                  if (rig.camera == null) {
                    rig.bind(view, (ThemedReactContext) view.getContext());
                    p.reject("CAMERA", "Starting camera");
                    return;
                  }
                  if (view.getPreviewStreamState().getValue()
                      != PreviewView.StreamState.STREAMING) {
                    p.reject("CAMERA", "Waiting for preview");
                    return;
                  }
                  rig.camera.takePicture(
                      storage,
                      new ImageCapture.OnImageCapturedCallback() {
                        @Override
                        public void onError(ImageCaptureException e) {
                          p.reject("CAMERA", "Camera temporarily unavailable");
                        }

                        @Override
                        public void onCaptureSuccess(ImageProxy image) {
                          long at = System.currentTimeMillis();
                          byte[] jpeg;
                          try {
                            jpeg = portraitJpeg(image);
                          } catch (Exception e) {
                            p.reject("CAMERA", "Cannot encode image");
                            return;
                          } finally {
                            image.close();
                          }
                          try {
                            p.resolve((double) db.insert(id, slot, at, jpeg));
                          } catch (Exception e) {
                            p.reject("STORE", "Cannot save photo");
                          }
                        }
                      });
                } catch (Exception ignored) {
                  p.reject("CAMERA", "Unable to start camera");
                }
              });
    }

    // Rotate pixels once for web viewers. Re-encoding strips EXIF and bounds SQLite cursor size.
    private static byte[] portraitJpeg(ImageProxy image) throws Exception {
      if (image.getFormat() != ImageFormat.JPEG)
        throw new IllegalArgumentException("Expected JPEG");
      ByteBuffer source = image.getPlanes()[0].getBuffer();
      byte[] raw = new byte[source.remaining()];
      source.get(raw);
      BitmapFactory.Options opt = new BitmapFactory.Options();
      opt.inSampleSize = 1;
      while (Math.max(image.getWidth(), image.getHeight()) / opt.inSampleSize > 1600)
        opt.inSampleSize *= 2;
      Bitmap original = BitmapFactory.decodeByteArray(raw, 0, raw.length, opt);
      Matrix rotation = new Matrix();
      rotation.postRotate(image.getImageInfo().getRotationDegrees());
      Bitmap rotated =
          Bitmap.createBitmap(
              original, 0, 0, original.getWidth(), original.getHeight(), rotation, true);
      if (rotated != original) original.recycle();
      try {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (int quality = 88; quality >= 48; quality -= 10) {
          out.reset();
          if (rotated.compress(Bitmap.CompressFormat.JPEG, quality, out)
              && out.size() > 0
              && out.size() < 1400000) return out.toByteArray();
        }
        throw new IllegalArgumentException("Image too large");
      } finally {
        rotated.recycle();
      }
    }

    @ReactMethod
    public void put(String id, double index, String signedUrl, Promise p) {
      storage.execute(
          () -> {
            final byte[] jpeg;
            try {
              jpeg = db.photo(id, (int) index);
            } catch (Exception e) {
              p.reject("STORE", "Missing local evidence");
              return;
            }
            network.execute(
                () -> {
                  HttpsURLConnection connection = null;
                  try {
                    URL url = new URL(signedUrl);
                    if (!"https".equals(url.getProtocol())
                        || !url.getHost().endsWith(".amazonaws.com"))
                      throw new IllegalArgumentException("Expected S3 URL");
                    connection = (HttpsURLConnection) url.openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(10000);
                    connection.setReadTimeout(20000);
                    connection.setRequestMethod("PUT");
                    connection.setDoOutput(true);
                    connection.setFixedLengthStreamingMode(jpeg.length);
                    connection.setRequestProperty("Content-Type", "image/jpeg");
                    try (OutputStream stream = connection.getOutputStream()) {
                      stream.write(jpeg);
                    }
                    int status = connection.getResponseCode();
                    if (status < 200 || status >= 300)
                      throw new IllegalStateException("Upload not confirmed");
                    p.resolve(null);
                  } catch (Exception e) {
                    p.reject("UPLOAD", "Photo was not confirmed");
                  } finally {
                    if (connection != null) connection.disconnect();
                  }
                });
          });
    }

    @Override
    public void invalidate() {
      ContextCompat.getMainExecutor(getReactApplicationContext()).execute(rig::release);
      storage.execute(db::close);
      storage.shutdown();
      network.shutdown();
      super.invalidate();
    }
  }
}
