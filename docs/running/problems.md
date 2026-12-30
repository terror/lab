# When something is wrong

Start with the check-up. It looks at the usual causes and says how to fix each
one.

```sh
cd ~/lab
./lab doctor
```

To see what Lab is doing, watch its log:

```sh
./lab logs
```

## Lab doesn’t start

Check that Docker is running, then look at the log. If Lab stopped working after
an update, [go back to the backup](backups.md) it made just before.

## You can’t sign in

Get a new link with `./lab people link`. It prints the link in your terminal, so
it works even if you forgot your password.

If the page opens but signing in fails, open Lab at the exact address
`./lab status` shows. Another address for the same computer doesn’t work.

## Lab can’t reach your model server

- Use `host.docker.internal` instead of `localhost` in the address.
- On Linux, the server has to
  [listen to more than its own computer](../start/local-models.md).
- Check that the server is running and that the port is right.

## Answers are slow

The first answer in a chat takes longest with a local model. If all of them are
slow, the model may not fit in your computer’s memory. Try a smaller one, and
test it:

```sh
./lab models test local/qwen3.5:9b
```

## Still stuck

[Open an issue](https://github.com/terror/lab/issues) with what you did and what
happened. Leave out anything private, such as names, links and keys.
