/**
 * Una cola que hace las tareas de una en una: cada una empieza cuando acaba la anterior, haya ido bien o mal. Para
 * guardados de varios pasos que no deben cruzarse (por ejemplo, pegar logros y deshacerlo al instante).
 */
export function oneAtATime(): (task: () => Promise<void>) => Promise<void> {
  let last: Promise<void> = Promise.resolve();
  return (task) => {
    const run = last.then(task);
    last = run.catch(() => {});
    return run;
  };
}
