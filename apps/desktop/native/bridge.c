// Electron owns the NSView. Only accept its handle from the main process.
#define NAPI_VERSION 8
#include <node_api.h>
#include <stdlib.h>
#include <string.h>
#include <sys/clonefile.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>

typedef void (*Completion)(void *, const char *);
extern void captureTestWindow(void *, void *, Completion);
extern bool setGlass(void *, const char *);
extern void observeSearch(void *, const char *, void *, Completion);
extern void preferences(void *, const char *, void *, Completion);
extern void editMedia(void *, const char *, void *, Completion);

static void deliver(napi_env env, napi_value callback, void *context,
                    void *data) {
  if (env && callback) {
    napi_value result, receiver;
    napi_get_undefined(env, &receiver);
    napi_create_string_utf8(env, data, NAPI_AUTO_LENGTH, &result);
    napi_call_function(env, receiver, callback, 1, &result, NULL);
  }
  free(data);
}

static void stream(void *ctx, const char *json) {
  if (!json) {
    napi_release_threadsafe_function(ctx, napi_tsfn_release);
    return;
  }
  napi_threadsafe_function fn = ctx;
  char *copy = strdup(json);
  if (napi_call_threadsafe_function(fn, copy, napi_tsfn_nonblocking) != napi_ok)
    free(copy);
}

static void complete(void *ctx, const char *json) {
  stream(ctx, json);
  stream(ctx, NULL);
}

static napi_value edit(napi_env env, napi_callback_info info) {
  napi_value args[3], resource;
  size_t n = 3, size, length;
  void *bytes, *kind;
  napi_get_cb_info(env, info, &n, args, NULL, &kind);
  const bool glass = kind == (void *)2;
  if (n != (glass ? 2 : 3) ||
      napi_get_buffer_info(env, args[0], &bytes, &size) != napi_ok ||
      size != sizeof(void *) ||
      napi_get_value_string_utf8(env, args[1], NULL, 0, &length) != napi_ok) {
    napi_throw_type_error(env, NULL, "Invalid native controls");
    return NULL;
  }
  char *json = malloc(length + 1);
  napi_get_value_string_utf8(env, args[1], json, length + 1, NULL);
  if (glass) {
    bool visible = setGlass(*(void **)bytes, json);
    free(json);
    napi_value result;
    napi_get_boolean(env, visible, &result);
    return result;
  }
  napi_create_string_utf8(env, "Chop media", NAPI_AUTO_LENGTH, &resource);
  napi_threadsafe_function fn;
  if (napi_create_threadsafe_function(env, args[2], NULL, resource, 0, 1, NULL,
                                      NULL, NULL, deliver, &fn) != napi_ok) {
    free(json);
    napi_throw_error(env, NULL, "Could not create callback");
    return NULL;
  }
  if (kind == (void *)4)
    captureTestWindow(*(void **)bytes, fn, complete);
  else if (kind == (void *)3)
    observeSearch(*(void **)bytes, json, fn, stream);
  else if (kind)
    preferences(*(void **)bytes, json, fn, stream);
  else
    editMedia(*(void **)bytes, json, fn, complete);
  free(json);
  return NULL;
}

// libuv does not implement COPYFILE_FICLONE on Darwin. Use the native
// exclusive operation on a regular file, falling back to fs.copyFile in JS.
static napi_value cloneMedia(napi_env env, napi_callback_info info) {
  napi_value args[2], result;
  size_t n = 2, lengths[2];
  char *paths[2] = {NULL, NULL};
  bool cloned = false;
  napi_get_cb_info(env, info, &n, args, NULL, NULL);
  if (n != 2) goto done;
  for (size_t i = 0; i < 2; i++) {
    if (napi_get_value_string_utf8(env, args[i], NULL, 0, &lengths[i]) != napi_ok)
      goto done;
    paths[i] = malloc(lengths[i] + 1);
    if (!paths[i] || napi_get_value_string_utf8(env, args[i], paths[i],
          lengths[i] + 1, NULL) != napi_ok || strlen(paths[i]) != lengths[i])
      goto done;
  }
  int fd = open(paths[0], O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  if (fd >= 0) {
    struct stat status;
    if (fstat(fd, &status) == 0 && S_ISREG(status.st_mode))
      cloned = fclonefileat(fd, AT_FDCWD, paths[1], CLONE_NOOWNERCOPY) == 0;
    close(fd);
  }
done:
  free(paths[0]);
  free(paths[1]);
  napi_get_boolean(env, cloned, &result);
  return result;
}

static napi_value init(napi_env env, napi_value exports) {
  napi_value function;
  napi_create_function(env, "cloneMedia", NAPI_AUTO_LENGTH, cloneMedia, NULL, &function);
  napi_set_named_property(env, exports, "cloneMedia", function);
  napi_create_function(env, "edit", NAPI_AUTO_LENGTH, edit, NULL, &function);
  napi_set_named_property(env, exports, "edit", function);
  napi_create_function(env, "settings", NAPI_AUTO_LENGTH, edit, (void *)1,
                       &function);
  napi_set_named_property(env, exports, "settings", function);
  napi_create_function(env, "glass", NAPI_AUTO_LENGTH, edit, (void *)2,
                       &function);
  napi_set_named_property(env, exports, "glass", function);
  napi_create_function(env, "search", NAPI_AUTO_LENGTH, edit, (void *)3,
                       &function);
  napi_set_named_property(env, exports, "search", function);
  napi_create_function(env, "capture", NAPI_AUTO_LENGTH, edit, (void *)4,
                       &function);
  napi_set_named_property(env, exports, "capture", function);
  return exports;
}
NAPI_MODULE(controls, init)
