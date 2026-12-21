# 1c_mcp

The HTTP handlers and JSON-RPC dispatcher in СервисОбъектов adapt
[1c_mcp by Vladimir Kharin](https://github.com/vladimir-kharin/1c_mcp/tree/df45f4b499989835cc5e3043b321640261614f44/src/1c_ext).
The original project identifies its license as MIT in its README.

The adapted files correspond to `HTTPServices/mcp_APIBackend/Ext/Module.bsl`
and `CommonModules/mcp_Диспетчер/Ext/Module.bsl`. This implementation
uses a single registry of object tools, preserves JSON keys, returns
structured results and restricts browser access. It omits other tool
containers, script execution and prompts. The extension also serves the
objects://types resource and shares object and register operations with REST.

## MIT License

Copyright (c) Vladimir Kharin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
