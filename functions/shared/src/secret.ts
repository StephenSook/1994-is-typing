import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

const read = new Map<string, Promise<string>>();

/** A key from the parameter store of AWS. It is read once for each start of the Lambda and never stands in its settings. */
export function secret(name: string, client = new SSMClient()): Promise<string> {
  let value = read.get(name);
  if (!value) {
    value = client.send(new GetParameterCommand({ Name: name, WithDecryption: true })).then((r) => {
      if (!r.Parameter?.Value) throw Error('an empty key');
      return r.Parameter.Value;
    });
    // A failed read is not kept, else this Lambda would stay broken until AWS throws it away.
    value.catch(() => read.delete(name));
    read.set(name, value);
  }
  return value;
}

export function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw Error(`the setting ${name} is missing`);
  return value;
}
