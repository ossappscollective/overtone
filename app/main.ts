// the app code is required inside a try so that an exception while a module loads is logged: the runtime swallows it otherwise
try {
    require('./bootstrap');
} catch (error) {
    console.log('BOOTSTRAP ERROR', String(error));
    String(error?.stack)
        .split('\n')
        .forEach((line) => console.log('BOOTSTRAP STACK', line));
}
