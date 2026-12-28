import { Environment, Interpreter, Template } from '@huggingface/jinja';

class Strict extends Interpreter {
  override evaluate(
    ...[statement, environment]: Parameters<Interpreter['evaluate']>
  ) {
    const value = super.evaluate(statement, environment);

    if (value.type === 'UndefinedValue') {
      throw new Error(`Nothing fills ${JSON.stringify(statement)}`);
    }

    return value;
  }
}

type Prompt<Values> = (values: Values) => string;

export function template<Values extends object>(
  source: string
): Prompt<Values> {
  const { parsed } = new Template(source);

  return (values) => {
    const environment = new Environment();

    for (const [name, value] of Object.entries(values)) {
      environment.set(name, value);
    }

    return new Strict(environment).run(parsed).toString().trimEnd();
  };
}

export function fixed(source: string) {
  return template<Record<string, never>>(source)({});
}
